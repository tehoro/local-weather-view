"""Publish a complete HRRR cycle before rotating the last two runs."""

from isal import igzip
import sys
import concurrent.futures as futures, os, time, hashlib, json, subprocess, gzip, shutil
from pathlib import Path
import numpy as np, pyproj, eccodes as ec, requests
from temperature import encode_temperature
import wind_tiles
from datetime import datetime, timedelta, timezone

HEADER = 2048


def make(frames, series, wind):
    data = bytearray(HEADER)
    offsets = [HEADER]
    for frame in [*frames, series, wind]:
        data.extend(frame)
        offsets.append(len(data))
    assert (
        len(offsets) == 39
        and offsets[-1] < 20000000
        and all(b > a for a, b in zip(offsets, offsets[1:]))
    )
    data[:HEADER] = json.dumps(dict(v=1, offsets=offsets)).encode().ljust(HEADER)
    return data


def extract(frame):
    raw = gzip.decompress(frame)
    n, r = divmod(len(raw), 327)
    assert n and not r
    return raw[: 111 * n], raw[111 * n : 277 * n], raw[277 * n :]


now = datetime.now(timezone.utc) - timedelta(hours=2)
RUN = now.replace(hour=now.hour // 6 * 6).strftime("%Y%m%d%H")
URL = f"https://noaa-hrrr-bdp-pds.s3.amazonaws.com/hrrr.{RUN[:8]}/conus/hrrr.t{RUN[8:]}z.wrfnatf"
ROOT = "https://lwv-fields.neilgordon.workers.dev/hrrr/"
REMOTE = ROOT + RUN + "/"
steps = list(range(1, 37))
N = 1799 * 1059


def init():
    global lat, lon, tiles, c, s
    proj = pyproj.Proj(
        proj="lcc", R=6371229, lat_1=38.5, lat_2=38.5, lon_0=-97.5, lat_0=38.5
    )
    x, y = proj(237.280472, 21.138123)
    j, i = np.divmod(np.arange(N), 1799)
    lon, lat = proj(x + i * 3000, y + j * 3000, inverse=True)
    angle = np.radians(lon + 97.5) * np.sin(np.radians(38.5))
    c, s = np.cos(angle), np.sin(angle)
    lat, lon = lat.astype("<f4"), lon.astype("<f4")
    k = np.floor(lat) * 1000 + np.floor(lon)
    order = np.argsort(k, kind="stable")
    tiles = {
        f"{int(np.floor(lon[t[0]]))}_{int(np.floor(lat[t[0]]))}": t
        for t in np.split(order, np.flatnonzero(np.diff(k[order])) + 1)
    }
    assert sum(map(len, tiles.values())) == N


def rotate(u, v):
    return u * c + v * s, v * c - u * s


def enc(q):
    return np.rint(20 * np.log1p(1e4 * np.maximum(q, 0))).clip(0, 255).astype("u1")


def one(h):
    start = time.monotonic()
    folder = Path(str(h))
    folder.mkdir()
    for suffix in [".idx", ""]:
        subprocess.run(
            [
                "curl",
                "-fsSL",
                "--retry",
                "4",
                "--retry-all-errors",
                "--max-time",
                "300",
                URL + f"{h:02d}.grib2" + suffix,
                "-o",
                folder / ("raw" + suffix),
            ],
            check=True,
        )
    raw = folder / "raw"
    size = raw.stat().st_size
    received = time.monotonic()
    offsets = {}
    for line in (folder / "raw.idx").read_text().splitlines():
        _, offset, cycle, var, level, step, *_ = line.split(":")
        assert cycle == "d=" + RUN
        if "hybrid" in level:
            offsets[var, int(level.split()[0])] = int(offset)
        elif level == "surface" and step.startswith(f"{h - 1}-{h} hour acc"):
            offsets[var, "hour"] = int(offset)
        elif level == "surface" and "acc" not in step:
            offsets[var, "sfc"] = int(offset)
        elif (level == "2 m above ground" and var == "TMP") or (
            level == "10 m above ground" and var in ("UGRD", "VGRD")
        ):
            offsets[var, "near"] = int(offset)
    with raw.open("rb") as fp:

        def read(var, l="sfc"):
            fp.seek(offsets[var, l])
            g = ec.codes_grib_new_from_file(fp)
            try:
                if var == "HGT" and l == "sfc":
                    assert [
                        ec.codes_get(g, k)
                        for k in (
                            "Nx",
                            "Ny",
                            "scanningMode",
                            "radius",
                            "DxInMetres",
                            "DyInMetres",
                        )
                    ] == [1799, 1059, 64, 6371229, 3000, 3000]
                if var in ("UGRD", "VGRD"):
                    assert ec.codes_get(g, "uvRelativeToGrid") == 1
                a = ec.codes_get_values(g).astype("f4")
                assert a.size == N and np.isfinite(a).all()
                return a
            finally:
                ec.codes_release(g)

        z0 = np.rint(read("HGT")).astype("<i2")
        land = (read("LAND") > 0.5).astype("u1")
        t = read("TMP", "near") - 273.15
        u, v = rotate(read("UGRD", "near"), read("VGRD", "near"))
        total = np.maximum(read("APCP", "hour"), 0)
        solid = np.clip(read("WEASD", "hour"), 0, total)
        depth = np.maximum(read("SNOD"), 0) * 100
        swe = np.maximum(read("WEASD"), 0)
        surface = np.array(
            [t, u, v, depth, np.clip(20 * swe, 0, 100), swe, np.zeros_like(t), solid],
            dtype="<f2",
        )
        series = np.array([t, u, v, total - solid, solid], dtype="<f2")
        assert np.isfinite(surface).all() and np.isfinite(series).all()
        z = np.empty((50, N), dtype="<u2")
        cloud, snow, rain, temp = [np.empty(z.shape, "u1") for _ in range(4)]
        winds = np.empty((9, N), dtype="<f4")
        for l in range(1, 51):
            a = read("HGT", l)
            if l > 1:
                assert (a > prev).all()
            prev = a
            z[-l] = np.maximum(0, np.rint(a))
            T = read("TMP", l)
            rho = 1000 * read("PRES", l) / (287.05 * T * (1 + 0.608 * read("SPFH", l)))
            temp[-l] = encode_temperature(T)
            cloud[-l] = enc(rho * (read("CLMR", l) + 0.23 * read("CIMIXR", l)))
            snow[-l] = enc(rho * (read("SNMR", l) + read("GRLE", l)))
            rain[-l] = enc(rho * read("RWMR", l))
            if l in (8, 17, 26):
                m = (8, 17, 26).index(l)
                winds[m] = z[-l] / 1000
                winds[3 + 2 * m : 5 + 2 * m] = rotate(read("UGRD", l), read("VGRD", l))
    raw.unlink()
    decoded = time.monotonic()
    with (folder / "frames").open("wb") as f:
        for name, ix in tiles.items():
            data = b"".join(
                a[..., ix].tobytes()
                for a in [lat, lon, z0, land, z, surface, cloud, snow, temp, rain]
            )
            assert len(data) == 327 * len(ix)
            buf = igzip.compress(data, compresslevel=2, mtime=0)
            f.write(
                len(buf).to_bytes(4, "little")
                + buf
                + series[:, ix].tobytes()
                + winds[:, ix].tobytes()
            )
    print(
        "Hour",
        h,
        "bytes",
        size,
        "download/decode/pack seconds",
        round(received - start, 2),
        round(decoded - received, 2),
        round(time.monotonic() - decoded, 2),
        "disk free GB",
        round(shutil.disk_usage(".").free / 1e9, 2),
        flush=True,
    )
    return size


def send(name, data):
    digest = hashlib.sha256(data).hexdigest()
    headers = {
        "Authorization": "Bearer " + os.environ["LWV_FIELDS_KEY"],
        "X-Checksum": digest,
    }
    url = ROOT + name if name == "latest.json" else REMOTE + name
    for attempt in range(5):
        try:
            r = requests.put(
                url,
                data=bytes(data),
                headers=headers,
                timeout=100,
                allow_redirects=False,
            )
            r.raise_for_status()
            assert int(r.text) == len(data)
            if name.endswith(".pack"):
                r = requests.head(
                    url, headers=headers, timeout=40, allow_redirects=False
                )
                r.raise_for_status()
                assert int(r.headers["Content-Length"]) == len(data)
            else:
                r = requests.get(url, timeout=40)
                r.raise_for_status()
                assert r.content == data
            return len(data)
        except Exception:
            if attempt == 4:
                raise
            time.sleep(2**attempt)


def package():
    files = [open(f"{h}/frames", "rb") for h in steps]
    for name, ix in tiles.items():
        n = len(ix)
        frames = []
        series = []
        wind = []
        for f in files:
            frame = f.read(int.from_bytes(f.read(4), "little"))
            assert len(extract(frame)[0]) == 111 * n
            frames.append(frame)
            series.append(f.read(10 * n))
            wind.append(np.frombuffer(f.read(36 * n), "<f4").reshape(9, n))
        x, y = map(int, name.split("_"))
        code = np.floor((lon[ix] - x) * 10) + 10 * np.floor((lat[ix] - y) * 10)
        cells, bins, counts = np.unique(code, return_inverse=True, return_counts=True)
        w = np.array(wind)
        rows = np.zeros((len(cells), 220), "f4")
        rows[:, 0] = cells
        np.add.at(rows[:, 1:4], bins, w[:, :3].mean(0).T)
        np.add.at(rows[:, 4:], bins, w[:, 3:].reshape(-1, n).T)
        rows[:, 1:] /= counts[:, None]
        data = make(
            frames,
            gzip.compress(b"".join(series), compresslevel=3, mtime=0),
            wind_tiles.encode(rows),
        )
        yield name + ".pack", data
    for f in files:
        assert not f.read(1)
        f.close()


def current():
    r = requests.get(ROOT + "latest.json", timeout=30)
    if r.status_code == 404:
        if os.getenv("INITIAL_HRRR") == "true":
            return ""
        raise RuntimeError("Missing HRRR index")
    r.raise_for_status()
    return r.json()["run"]


def prune():
    r = requests.post(
        ROOT + "prune",
        headers={"Authorization": "Bearer " + os.environ["LWV_FIELDS_KEY"]},
        timeout=90,
    )
    r.raise_for_status()
    print("Retired objects", r.json())


if __name__ == "__main__":
    previous = current()
    print("HRRR", RUN, "previous", previous)
    if previous >= RUN:
        prune()
        sys.exit(0)
    requests.get(URL + "36.grib2.idx", timeout=30).raise_for_status()
    start = time.monotonic()
    with futures.ProcessPoolExecutor(3, initializer=init) as pool:
        download = sum(pool.map(one, steps))
    init()
    print("Converted", download, "bytes in", time.monotonic() - start, "s", flush=True)
    uploaded = 0
    pending = []
    with futures.ThreadPoolExecutor(12) as pool:
        for i, (key, data) in enumerate(package()):
            pending.append(pool.submit(send, key, data))
            if len(pending) >= 24:
                uploaded += pending.pop(0).result()
            if i % 100 == 0:
                print("Tile", i, key, uploaded, flush=True)
        uploaded += sum(f.result() for f in pending)
    manifest = dict(
        run=RUN,
        model="hrrr",
        levels=50,
        tileDegrees=1,
        spacingKm=3,
        minutes=60,
        steps=steps,
        tiles=list(tiles),
        hourlyGrid=True,
        precipitationProfiles=True,
        wind="f16",
        source="NOAA HRRR",
        packedBytes=uploaded,
        inputBytes=download,
    )
    assert len(tiles) == 1844
    for part in ("1", "36", "wind", "series"):
        r = requests.get(REMOTE + part + "/-106_39.bin", timeout=40)
        r.raise_for_status()
        assert r.content
        if part.isdigit():
            extract(r.content)
    send("manifest.json", json.dumps(manifest).encode())
    print("DONE", len(tiles), uploaded, "bytes", time.monotonic() - start, "s")

    assert previous == current()
    runs = [RUN] + ([previous] if previous else [])
    send(
        "latest.json",
        json.dumps(dict(run=RUN, previous=previous or None, runs=runs)).encode(),
    )
    prune()
