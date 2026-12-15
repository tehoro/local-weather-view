"""Local Weather View. Run from the project root after npm ci."""

import argparse, hashlib, html, json, os, re, sys, subprocess, threading, traceback
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from time import monotonic
from urllib.parse import urlsplit, parse_qs
import requests
from fetch_scene import constants, forecast, root
from local_terrain import make, skyline
from outline import grid
from probe import collection
from local_series import cached_points

UTC = timezone.utc
STAMP = "%Y-%m-%dT%H:%M:%SZ"
FIELDS = (
    "QC QI QS QR TQC TQI TQS TQR W_SNOW SNOWC SNOW_GSP H_SNOW T_2M U_10M V_10M".split()
)
jobs = {}
queue = ThreadPoolExecutor(1)
lock = threading.Lock()
catalogue = []
checked = -1000
outline = json.loads(Path("selector/area.json").read_text())


def inside(lat, lon):
    # Approximate for search. The native grid is authoritative at build time.
    odd = False
    for (y, x), (v, u) in zip(outline, outline[1:]):
        if (y > lat) != (v > lat) and lon < x + (u - x) * (lat - y) / (v - y):
            odd = not odd
    return odd


def search(query):
    def provider(swiss):
        try:
            if swiss:
                url = "https://api3.geo.admin.ch/rest/services/api/SearchServer"
                params = dict(
                    type="locations",
                    searchText=query,
                    sr=4326,
                    limit=12,
                    origins="zipcode,gazetteer,gg25",
                )
            else:
                url = "https://geocoding-api.open-meteo.com/v1/search"
                params = dict(name=query, count=30, language="en")
            r = requests.get(url, params=params, timeout=8)
            r.raise_for_status()
            rows = []
            for x in r.json().get("results", []):
                if swiss:
                    a = x["attrs"]
                    lat, lon = a["lat"], a["lon"]
                    label = html.unescape(re.sub("<[^>]+>", "", a["label"]))
                else:
                    lat, lon = x["latitude"], x["longitude"]
                    label = ", ".join(
                        filter(
                            None, [x["name"], x.get("admin1"), x.get("country_code")]
                        )
                    )
                if inside(lat, lon):
                    rows.append([label, lat, lon])
            return rows
        except (requests.RequestException, KeyError, ValueError):
            return None

    with ThreadPoolExecutor(2) as pool:
        world, ch = pool.map(provider, [False, True])
    if world is None and ch is None:
        raise ValueError("Search unavailable. Pick a map point or enter coordinates.")
    return (world or [])[:6] + (ch or [])[:6]


def available(run, var):
    r = requests.post(
        "https://data.geo.admin.ch/api/stac/v1/search",
        json={
            "collections": [collection],
            "forecast:variable": var,
            "forecast:reference_datetime": run.strftime(STAMP),
            "forecast:perturbed": False,
            "limit": 100,
        },
        timeout=12,
    )
    r.raise_for_status()
    return {
        int(
            (
                datetime.strptime(x["properties"]["datetime"], STAMP).replace(
                    tzinfo=UTC
                )
                - run
            ).total_seconds()
            / 3600
        )
        for x in r.json()["features"]
    }


def cycles():
    global catalogue, checked
    with lock:
        if monotonic() - checked < 300:
            return catalogue
        now = datetime.now(UTC)
        start = now.replace(hour=now.hour // 3 * 3, minute=0, second=0, microsecond=0)
        rows = []
        for offset in range(0, 15, 3):
            run = start - timedelta(hours=offset)
            try:
                steps = available(run, "QC")
                if not steps:
                    continue
                with ThreadPoolExecutor(5) as pool:
                    for v, values in zip(
                        FIELDS[1:], pool.map(lambda v: available(run, v), FIELDS[1:])
                    ):
                        steps &= values
                        if v == "SNOW_GSP":
                            steps &= {k + 1 for k in values} | {1}
                steps = sorted(k for k in steps if 1 <= k <= 33)
                if steps:
                    rows.append(dict(run=run.strftime("%Y%m%d%H"), steps=steps))
                if len(rows) >= 2:
                    break
            except requests.RequestException:
                continue
        if rows:
            catalogue = rows
            checked = monotonic()
        return catalogue


def validate(raw):
    lat, lon = [round(float(raw[k]), 5) for k in ("lat", "lon")]
    bearing = round(float(raw["bearing"])) % 360
    if not (42 <= lat <= 51 and -1 <= lon <= 18):
        raise ValueError("Outside ICON-CH1 coverage")
    cycle = raw["run"]
    run = datetime.strptime(cycle, "%Y%m%d%H").replace(tzinfo=UTC)
    step = int(raw["step"])
    if len(cycle) != 10 or run.hour % 3 or not 1 <= step <= 33:
        raise ValueError("Invalid forecast hour")
    if not any(r["run"] == cycle and step in r["steps"] for r in catalogue):
        raise ValueError("Run unavailable. Refresh the forecasts.")
    name = re.sub(r"[^\w .,'’()°–-]", "", str(raw.get("name", "")))[:76].strip()
    return dict(
        lat=lat,
        lon=lon,
        bearing=bearing,
        run=cycle,
        step=step,
        fine=raw.get("fine", True) is True,
        name=name,
    )


def workdir(key):
    return root / key[:10] / ("local-" + key[11:])


def generate(key, p):
    status = jobs[key]

    def report(text):
        status["message"] = text
        print(key, text, flush=True)

    try:
        lat, lon, bearing, cycle, k, fine = [
            p[a] for a in ("lat", "lon", "bearing", "run", "step", "fine")
        ]
        run = datetime.strptime(cycle, "%Y%m%d%H").replace(tzinfo=UTC)
        work = workdir(key)
        work.mkdir(parents=True, exist_ok=True)
        report("Checking the ICON grid")
        constants(run)
        tree = grid(next(work.parent.glob("horizontal*grib2")))
        if tree.query([lon * 77, lat * 111])[0] > 0.92:
            raise ValueError(
                "Outside the native ICON-CH1 grid. Choose another location."
            )
        del tree
        terrain = f"{lat:.5f}_{lon:.5f}_{bearing}_{int(fine)}"
        folder = root / "maps" / terrain
        with ThreadPoolExecutor(1) as pool:
            surface = pool.submit(make, lat, lon, bearing, folder, fine, report)
            report("Loading hourly ICON-CH1 fields")
            forecast(run, k)
            report("Weather loaded · preparing terrain")
            surface.result()
        point = json.loads((folder / "terrain.json").read_text())
        point.update(
            pitch=skyline(folder, point["base"]),
            lat=lat,
            lon=lon,
            bearing=bearing,
            mapId=terrain,
            request=p,
        )
        env = dict(
            os.environ,
            LWV_SCENE="selector",
            LWV_LOCATION=json.dumps(point),
            LWV_RUN=cycle,
            LWV_STEPS=str(k),
        )
        (work / "partial").unlink(missing_ok=True)
        for name, msg in [
            ("grid", "Locating model cells"),
            ("snowline", "Estimating snow cover"),
            ("pack_icon", "Preparing cloud and snow layers"),
            ("metadata", "Setting the camera and sunlight"),
        ]:
            report(msg)
            subprocess.run(
                [sys.executable, Path(__file__).resolve().with_name(name + ".py")],
                cwd=work,
                env=env,
                check=True,
            )
        (work / "ready").touch()
        status.update(state="ready", message="View ready")
    except Exception as exc:
        traceback.print_exc()
        message = (
            str(exc)
            if isinstance(exc, (RuntimeError, ValueError)) and "http" not in str(exc)
            else "The data could not be processed. Retry or select another hour."
        )
        status.update(state="error", message=message)


def request_view(raw):
    p = validate(raw)
    key = (
        p["run"]
        + "-"
        + hashlib.sha256(json.dumps([3, p], sort_keys=True).encode()).hexdigest()[:20]
    )
    with lock:
        if (workdir(key) / "ready").exists():
            jobs[key] = dict(state="ready", message="Cached view")
        elif jobs.get(key, {}).get("state") != "loading":
            if any(j["state"] == "loading" for j in jobs.values()):
                raise ValueError("Another view is loading. Try again shortly.")
            jobs[key] = dict(state="loading", message="Starting")
            queue.submit(generate, key, p)
    return dict(key=key, **jobs[key])


def page(site):
    scene = json.loads((site / "scene.json").read_text())
    name = html.escape(scene["request"]["name"] or scene["place"])
    run = scene["run"][:13].replace("T", " ") + " UTC"
    warning = (
        " · Partial weather coverage near the model edge" if scene["partial"] else ""
    )
    text = Path("web/index.html").read_text()
    text = (
        text.replace("Zermatt village", "Camera")
        .replace("Zermatt", name)
        .replace("Matterhorn", "Initial view")
        .replace("1,609 m", f'<span id="eye">{scene["eye"]} m</span>')
    )
    text = (
        text.replace(
            "Archived ICON-CH1 · 00 UTC forecast · Sunday 13 December 2026",
            "ICON-CH1 · " + run + " run · " + scene["terrain"] + warning,
        )
        .replace("13 Dec 2026 00 UTC", run)
        .replace("eleven forecast hours", "forecast")
        .replace("examples/zermatt/data.js", "data.js")
    )
    text = text.replace(
        "Terrain is most detailed around the\n        Initial view.",
        "Terrain resolution varies with data availability.",
    ).replace("nearest village", "nearest model")
    return (
        text.replace(
            "<header>",
            '<a href="/" id="back">← Choose location and hour</a> · <a href="/about.html">About &amp; credits</a><header>',
        )
        .replace(
            "https://localweatherview.neilgordon.me/about.html", "/about.html"
        )
        .replace('src="app.js"', 'src="/app.js"')
        .encode()
    )


class Handler(BaseHTTPRequestHandler):
    def send(self, body, mime="application/json", status=200, cache=False):
        if not isinstance(body, bytes):
            body = json.dumps(body, allow_nan=False).encode()
        self.send_response(status)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(body)))
        self.send_header(
            "Cache-Control", "private, max-age=86400" if cache else "no-store"
        )
        self.end_headers()
        self.wfile.write(body)

    def valid(self):
        return self.headers.get("Host") in {
            f"{h}:{self.server.server_port}" for h in ("localhost", "127.0.0.1")
        } and self.headers.get("Sec-Fetch-Site") not in ("cross-site", "same-site")

    def do_POST(self):
        if (
            not self.valid()
            or self.path != "/build"
            or self.headers.get_content_type() != "application/json"
        ):
            return self.send_error(403)
        try:
            n = int(self.headers.get("Content-Length", "0"))
            if not 0 < n <= 1024:
                raise ValueError("Invalid request")
            self.send(request_view(json.loads(self.rfile.read(n))))
        except (ValueError, KeyError, TypeError, OverflowError) as e:
            self.send({"error": str(e)}, status=400)

    def do_GET(self):
        if not self.valid():
            return self.send_error(403)
        url = urlsplit(self.path)
        path = url.path
        try:
            if path == "/runs":
                return self.send(cycles())
            if path == "/search":
                q = parse_qs(url.query).get("q", [""])[0].strip()
                return self.send(search(q) if 2 <= len(q) <= 80 else [])
            if re.fullmatch(r"/grindelwald/swissimage-(13|15|16)\.bin", path):
                return self.send(
                    (Path("dist/site") / path[1:]).read_bytes(),
                    "application/octet-stream",
                    cache=True,
                )
            if path == "/":
                return self.send(
                    Path("selector/index.html").read_bytes(), "text/html; charset=utf-8"
                )
            if path in [
                "/selector.js",
                "/style.css",
                "/area.json",
                "/leaflet.js",
                "/leaflet.css",
                "/app.js",
                "/aerial.js",
                "/meteogram.js",
                "/border.js",
                "/about.html",
                "/view.mjs", "/moon.mjs", "/moon-data.mjs",
                "/noise.gz",
            ]:
                base = (
                    "node_modules/leaflet/dist"
                    if path.startswith("/leaflet")
                    else "web"
                    if path
                    in (
                        "/app.js",
                        "/view.mjs", "/moon.mjs", "/moon-data.mjs",
                        "/aerial.js",
                        "/border.js",
                        "/meteogram.js",
                    )
                    else "web/examples/zermatt"
                    if path == "/noise.gz"
                    else "selector"
                )
                mime = {
                    ".html": "text/html; charset=utf-8",
                    ".css": "text/css",
                    ".js": "text/javascript",
                    ".mjs": "text/javascript",
                    ".json": "application/json",
                    ".gz": "application/octet-stream",
                }[Path(path).suffix]
                return self.send(
                    Path(base + path).read_bytes(), mime, cache=path == "/noise.gz"
                )
            if re.fullmatch(
                r"/terrain/-?\d+\.\d{5}_-?\d+\.\d{5}_\d{1,3}_[01]/(alps|peak)\.gz", path
            ):
                return self.send(
                    (root / "maps" / path[9:]).read_bytes(),
                    "application/octet-stream",
                    cache=True,
                )
            m = re.fullmatch(
                r"/(status|v)/(\d{10}-[a-f0-9]{20})(/|/data.js|/series.json|/frame.json|/ray.wgsl|/h0.gz)?",
                path,
            )
            if m:
                action, key, suffix = m.groups()
                work = workdir(key)
                site = work / "site"
                if action == "status":
                    return self.send(
                        jobs.get(
                            key, {"state": "error", "message": "Start a new request."}
                        )
                    )
                if not (work / "ready").exists():
                    return self.send_error(404)
                if suffix == "/":
                    return self.send(page(site), "text/html; charset=utf-8")
                if suffix == "/series.json":
                    return self.send(cached_points(work))
                if suffix == "/frame.json":
                    # Existing cached packs store a JSON literal per declaration.
                    frame = {}
                    for line in (site / "data.js").read_text().splitlines():
                        name, value = line.removeprefix("const ").split("=", 1)
                        frame[name] = json.loads(value.removesuffix(";"))
                    return self.send(frame, cache=True)
                if suffix == "/data.js":
                    return self.send(
                        b"globalThis.localPack="
                        + (site / "scene.json").read_bytes()
                        + b";\n"
                        + (site / "data.js").read_bytes(),
                        "text/javascript; charset=utf-8",
                    )
                if suffix == "/ray.wgsl":
                    return self.send(Path("web/ray.wgsl").read_bytes(), "text/plain")
                if suffix == "/h0.gz":
                    return self.send(
                        (site / "h0.gz").read_bytes(),
                        "application/octet-stream",
                        cache=True,
                    )
            self.send_error(404)
        except (BrokenPipeError, ConnectionResetError):
            pass
        except Exception as exc:
            traceback.print_exc()
            self.send(
                {
                    "error": str(exc)
                    if isinstance(exc, ValueError)
                    else "Service unavailable"
                },
                status=503,
            )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=18748)
    args = parser.parse_args()
    with ThreadingHTTPServer(("127.0.0.1", args.port), Handler) as server:
        print(f"http://127.0.0.1:{args.port}/", flush=True)
        server.serve_forever()
