"""Publish complete Ross Island Polar WRF d05 forecasts, oldest first."""

import concurrent.futures as pool
import hashlib, json, os, time, threading
from pathlib import Path
import numpy as np
import requests, eccodes as ec
from isal import igzip
from temperature import encode_temperature
from wind_tiles import encode

import re
from scipy.spatial import cKDTree

ROOT = "https://lwv-fields.neilgordon.workers.dev/amps/"
SOURCE = "https://www2.mmm.ucar.edu/rt/amps/wrf_grib/"
PRESS = [
    100,
    150,
    200,
    250,
    300,
    400,
    500,
    600,
    700,
    800,
    850,
    875,
    900,
    925,
    950,
    975,
    1000,
]
HOURS = list(range(1, 40))
local = threading.local()


def request(url, data=None, span=None):
    if not hasattr(local, "client"):
        local.client = requests.Session()
    for k in range(5):
        try:
            if data is None:
                headers = (
                    {} if span is None else {"Range": f"bytes={span[0]}-{span[1] - 1}"}
                )
                r = local.client.get(url, headers=headers, timeout=(15, 180))
                if span and (
                    r.status_code != 206
                    or not r.headers.get("Content-Range", "").startswith(
                        headers["Range"].replace("=", " ") + "/"
                    )
                    or len(r.content) != span[1] - span[0]
                ):
                    raise ValueError("Invalid GRIB byte range")
            else:
                assert url.startswith(ROOT)
                r = local.client.put(
                    url,
                    headers={
                        "Authorization": "Bearer " + os.environ["LWV_FIELDS_KEY"],
                        "X-Checksum": hashlib.sha256(data).hexdigest(),
                    },
                    data=data,
                    timeout=60,
                    allow_redirects=False,
                )
            r.raise_for_status()
            if data is not None and r.text != str(len(data)):
                raise ValueError("Short upload")
            return r.content
        except (requests.RequestException, ValueError) as e:
            print(url, str(e)[:120], flush=True)
            if k == 4:
                raise
            time.sleep(2**k)


def compress(x):
    return igzip.compress(x, compresslevel=2, mtime=0)


def process(h, summit_only=False):
    url = SRC + f"{h:03d}"
    idx = request(url + ".idx").decode().splitlines()
    records = {}
    levels = {str(p) + " mb" for p in PRESS}
    for line, nxt in zip(idx, idx[1:]):
        f = line.split(":")
        assert f[2] == "d=" + RUN[2:]
        v, l = f[3], f[11]
        # 600 hPa is close to the ~3.8 km rim in the cold Ross Island atmosphere.
        summit = (l == "600 mb" and v in ("UGRD", "VGRD", "TMP", "RH", "HGT")) or (
            l == "sfc" and v in ("NLAT", "ELON")
        )
        if summit_only and not summit:
            continue
        if v == "APCP" and f[7:10] != ["TR=4", f"P1={h - 1}", f"P2={h}"]:
            continue
        if summit or (
            (
                v in ("TMP", "HGT", "RWMR", "ICMR", "CLWMR", "SNMR")
                and l in levels | {"2 m above gnd", "sfc"}
            )
            or (
                v in ("UGRD", "VGRD")
                and l in ("850 mb", "600 mb", "300 mb", "10 m above gnd")
            )
            or (
                l == "sfc"
                and (
                    v in ("NLAT", "ELON", "APCP", "LAND", "PRES")
                    or (h == 6 and v in ("ICEC", "ALBDO"))
                )
            )
        ):
            records[v, l] = (int(f[1]), int(nxt.split(":")[1]))
    spans = []
    for start, end in sorted(records.values()):
        if spans and start - spans[-1][1] < 1300000:
            spans[-1][1] = end
        else:
            spans.append([start, end])
    chunks = [(a, request(url + ".grb", span=(a, b))) for a, b in spans]

    def get(var, lev="sfc", ix=None):
        start, end = records[var, lev]
        msg = next(
            chunk[start - a : end - a]
            for a, chunk in chunks
            if a <= start and end <= a + len(chunk)
        )
        assert msg.startswith(b"GRIB") and msg.endswith(b"7777")
        g = ec.codes_new_from_message(msg)
        try:
            assert (
                ec.codes_get(g, "dataDate") == int(RUN[:8])
                and ec.codes_get(g, "dataTime") == int(RUN[8:]) * 100
            )
            if var in ("UGRD", "VGRD"):
                assert ec.codes_get(g, "uvRelativeToGrid") == 1
            a = ec.codes_get_values(g)
            assert len(a) == 768 * 900
            return a.astype("f4") if ix is None else a[ix].astype("f4")
        finally:
            ec.codes_release(g)

    lat, lon = get("NLAT"), get("ELON")
    # Nearest d05 column to the inner crater, not the observer. Rotate the
    # grid-relative components to true east and north as for the wind tiles.
    cell = np.argmin(((lon - 167.16) * 0.216) ** 2 + (lat + 77.527) ** 2)
    assert abs(lat[cell] + 77.527) < 0.01 and abs(lon[cell] - 167.16) < 0.04
    angle = np.radians(float(lon[cell]) - 180)
    u, v, temp, rh, z = (
        float(get(k, "600 mb")[cell]) for k in ("UGRD", "VGRD", "TMP", "RH", "HGT")
    )
    assert (
        3000 < z < 4800 and 170 < temp < 300 and 0 <= rh < 200 and np.hypot(u, v) < 150
    )
    row = [
        round(float(x), 2)
        for x in (
            np.cos(angle) * u - np.sin(angle) * v,
            np.sin(angle) * u + np.cos(angle) * v,
            temp - 273.15,
            rh,
            z,
        )
    ]
    if summit_only:
        return row
    if h == 6:
        ice = get("ICEC")
        snow = np.clip((get("ALBDO") - 30) / 45, 0, 1) * (1 - ice)
        tree = cKDTree(np.column_stack([lat, lon * 0.21]))
        y, x = np.mgrid[-80.5:-74.5:601j, 155:179:601j]
        dist, i = tree.query(np.stack([y, x * 0.21], axis=-1))
        arr = np.rint(np.stack([snow[i], ice[i]], axis=-1) * 255).astype("u1")
        arr[dist > 0.02] = 0
        arr.tofile("ground.bin")
    ix = np.flatnonzero((lat >= -79) & (lat < -76) & (lon >= 162) & (lon < 173))
    lat, lon = lat[ix], lon[ix]
    n = len(ix)
    assert 50000 < n < 200000

    def read(v, l="sfc"):
        return get(v, l, ix)

    z0 = np.rint(read("HGT")).clip(0, 5000).astype("<i2")
    land = (read("LAND") > 0.5).astype("u1")
    assert 3000 < z0.max() < 4200
    c, s = np.cos(np.radians(lon - 180)), np.sin(np.radians(lon - 180))

    def wind(l):
        u, v = read("UGRD", l), read("VGRD", l)
        return c * u - s * v, s * u + c * v

    low = "2 m above gnd"
    t = read("TMP", low) - 273.15
    u, v = wind("10 m above gnd")
    total = np.maximum(read("APCP"), 0)
    # Hourly APCP has no phase partition. Estimate using near-surface temperature.
    solid = total * np.clip((2 - t) / 2, 0, 1)
    series = np.array([t, u, v, total - solid, solid], dtype="<f2")
    zero = np.zeros_like(t)
    surface = np.array([t, u, v, zero, zero, zero, zero, solid], dtype="<f2")
    assert np.isfinite(series).all() and np.max(np.abs(t)) < 95 and total.max() < 200
    z = np.empty((18, n), "<u2")
    cloud, snow, temp, rain = [np.empty_like(z, dtype="u1") for _ in range(4)]

    def enc(a):
        return np.rint(20 * np.log1p(1e4 * np.maximum(a, 0))).clip(0, 255).astype("u1")

    for i, p in enumerate(PRESS + [None]):
        l = f"{p} mb" if p else low
        a = read("HGT", l) if p else z0 + 2
        above = a > z0 + 2
        z[i] = np.maximum(z0 + 2, np.rint(a))
        T = read("TMP", l)
        rho = (p * 100 if p else read("PRES")) / (287.05 * T) * 1000
        temp[i] = encode_temperature(T)
        cloud[i] = enc(rho * (read("CLWMR", l) + 0.23 * read("ICMR", l)))
        snow[i] = enc(rho * read("SNMR", l))
        rain[i] = enc(rho * read("RWMR", l))
    for a in (cloud, snow, rain, temp):
        np.copyto(a, a[-1:], where=z == z[-1])
    assert (z[:-1] >= z[1:]).all() and z.max() < 22000
    w = np.empty((9, n), "f4")
    for j, level in enumerate([850, 600, 300]):
        l = f"{level} mb"
        w[j] = z[PRESS.index(level)] / 1000
        w[3 + 2 * j : 5 + 2 * j] = np.where(w[j] > (z0 + 2) / 1000, wind(l), [u, v])
    assert np.abs(w).max() < 180
    names = []
    key = 1000 * np.floor(lat) + np.floor(lon)
    for k in np.unique(key):
        b = np.flatnonzero(key == k)
        x, y = int(lon[b[0]]), int(np.floor(lat[b[0]]))
        name = f"{x}_{y}"
        names.append(name)
        frame = compress(
            b"".join(
                a[..., b].tobytes()
                for a in (lat, lon, z0, land, z, surface, cloud, snow, temp, rain)
            )
        )
        Path(f"{h}-{name}").write_bytes(frame)
        code = np.floor((lon[b] - x) * 10) + 10 * np.floor((lat[b] - y) * 10)
        cells, bins, counts = np.unique(code, return_inverse=True, return_counts=True)
        rows = np.zeros((len(cells), 10), "f4")
        rows[:, 0] = cells
        np.add.at(rows[:, 1:], bins, w[:, b].T)
        rows[:, 1:] /= counts[:, None]
        np.save(f"{h}-{name}.wind", rows)
        Path(f"{h}-{name}.series").write_bytes(series[:, b].tobytes())
    scott = np.argmin(((lon - 166.76) * 0.21) ** 2 + (lat + 77.85) ** 2)
    print(
        "Hour",
        h,
        "cells",
        n,
        "Scott Base: T,U,V,rain,snow",
        series[:, scott].tolist(),
        "cloud",
        int(cloud[:, scott].max()),
        "max precipitation",
        float(total.max()),
        flush=True,
    )
    return (
        names,
        sum(len(c) for _, c in chunks),
        hashlib.sha256(ix.tobytes() + lat.tobytes() + lon.tobytes()).hexdigest(),
        row,
    )


def upload(name):
    wind = np.stack([np.load(f"{h}-{name}.wind.npy") for h in HOURS])
    rows = np.column_stack(
        [
            wind[0, :, 0],
            wind[:, :, 1:4].mean(0),
            wind[:, :, 4:].transpose(1, 0, 2).reshape(wind.shape[1], -1),
        ]
    )
    series = compress(b"".join(Path(f"{h}-{name}.series").read_bytes() for h in HOURS))
    parts = [Path(f"{h}-{name}").read_bytes() for h in HOURS] + [series, encode(rows)]
    offsets = [2048]
    for part in parts:
        offsets.append(offsets[-1] + len(part))
    header = json.dumps(dict(v=1, offsets=offsets)).encode()
    assert len(header) <= 2048
    data = header.ljust(2048) + b"".join(parts)
    request(DEST + name + ".pack", data)
    assert request(DEST + "39/" + name + ".bin") == parts[38]
    return len(data)


def publish(run, previous):
    global RUN, SRC, DEST
    RUN = run
    SRC = SOURCE + RUN + "/" + RUN + "_WRF_d5_f"
    DEST = ROOT + RUN + "/"
    print("Preparing", run, flush=True)
    with pool.ThreadPoolExecutor(3) as executor:
        results = list(executor.map(process, HOURS))
    tiles = results[0][0]
    assert all(r[0] == tiles and r[2] == results[0][2] for r in results)
    with pool.ThreadPoolExecutor(8) as executor:
        size = sum(executor.map(upload, tiles))
    manifest = dict(
        run=RUN,
        model="amps",
        levels=18,
        tileDegrees=1,
        spacingKm=0.89,
        minutes=60,
        steps=HOURS,
        tiles=tiles,
        hourlyGrid=True,
        erebus600=[r[3] for r in results],
        precipitationProfiles=True,
        wind="f16",
        source="NSF NCAR AMPS Polar WRF d05",
        packedBytes=size,
        inputBytes=sum(r[1] for r in results),
    )
    request(DEST + "manifest.json", json.dumps(manifest).encode())
    print(manifest)
    ground = Path("ground.bin").read_bytes()
    request(DEST + "ground.bin", ground)
    assert request(DEST + "ground.bin") == ground
    assert json.loads(request(DEST + "manifest.json")) == manifest
    latest = dict(
        run=RUN, previous=previous, runs=[RUN, previous] if previous else [RUN]
    )
    request(ROOT + "latest.json", json.dumps(latest).encode())
    assert json.loads(request(ROOT + "latest.json")) == latest


def add_summit(run):
    """Upgrade a retained pre-plume manifest without touching its weather packs."""
    global RUN, SRC, DEST
    assert re.fullmatch(r"\d{8}(00|12)", run)
    RUN = run
    SRC = SOURCE + run + "/" + run + "_WRF_d5_f"
    DEST = ROOT + run + "/"
    url = DEST + "manifest.json"
    manifest = json.loads(request(url + "?check=erebus-" + str(time.time_ns())))
    assert manifest["run"] == run and manifest["steps"] == HOURS
    if "erebus600" not in manifest:
        with pool.ThreadPoolExecutor(3) as executor:
            manifest["erebus600"] = list(
                executor.map(lambda h: process(h, True), HOURS)
            )
        request(url, json.dumps(manifest).encode())
        assert json.loads(request(url + "?verify=" + str(time.time_ns()))) == manifest
        print("Added summit model data at 600 hPa", run, flush=True)


if __name__ == "__main__":
    r = requests.get(ROOT + "latest.json", timeout=30)
    if r.status_code == 404 and os.environ.get("INITIAL_AMPS") == "true":
        current = None
    else:
        r.raise_for_status()
        current = r.json()["run"]
        assert re.fullmatch(r"\d{8}(00|12)", current)
    if os.environ.get("BACKFILL_SUMMIT") == "true":
        for run in r.json()["runs"]:
            add_summit(run)
    runs = sorted(
        set(re.findall(r"href=['\"](\d{8}(?:00|12))/?['\"]", request(SOURCE).decode()))
    )
    assert runs, "Empty NCAR directory"
    ready = []
    for run in reversed(runs):
        if current and run <= current:
            break
        listing = request(SOURCE + run + "/").decode()
        if all(
            f"{run}_WRF_d5_f{h:03d}.{ext}" in listing
            for h in HOURS
            for ext in ("idx", "grb")
        ):
            ready.append(run)
        if len(ready) == 2:
            break
    for run in reversed(ready):
        publish(run, current)
        current = run
    if not current:
        raise RuntimeError("No complete AMPS cycle")
    r = requests.post(
        ROOT + "prune",
        headers={"Authorization": "Bearer " + os.environ["LWV_FIELDS_KEY"]},
        timeout=90,
    )
    r.raise_for_status()
    print("Latest AMPS", current, "removed", r.json())
