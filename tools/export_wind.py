"""Extract the archived run's three representative cloud motion layers."""

from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta
import sys
import json
import numpy as np
import eccodes as ec
import requests
from probe import collection, messages
import wind_tiles

LEVELS = (65, 40, 20)


def fetch(folder, steps, var):
    missing = [
        k
        for k in steps
        if not any(
            (folder / f"{var}{k:02}.{suffix}").exists() for suffix in ("grb", "layers")
        )
    ]
    if not missing:
        return
    run = datetime.strptime(folder.name, "%Y%m%d%H")
    stamp = "%Y-%m-%dT%H:%M:%SZ"
    r = requests.post(
        "https://data.geo.admin.ch/api/stac/v1/search",
        json={
            "collections": [collection],
            "limit": 100,
            "forecast:variable": var,
            "forecast:reference_datetime": run.strftime(stamp),
            "forecast:perturbed": False,
        },
        timeout=35,
    )
    r.raise_for_status()
    urls = {
        f["properties"]["datetime"]: next(iter(f["assets"].values()))["href"]
        for f in r.json()["features"]
    }

    def subset(k):
        url = urls[(run + timedelta(hours=k)).strftime(stamp)]
        # This cycle has fixed GRIB message sizes. Check metadata before use.
        size = 2296159
        data = bytearray()
        with requests.Session() as session:
            for level in LEVELS:
                span = f"{(level-1)*size}-{level*size-1}"
                with session.get(
                    url, headers={"Range": "bytes=" + span}, stream=True, timeout=60
                ) as response:
                    if (
                        response.status_code != 206
                        or response.headers.get("Content-Range")
                        != f"bytes {span}/{80*size}"
                        or len(response.content) != size
                    ):
                        raise ValueError(f"Supply full {var}{k:02}.grb instead")
                    data.extend(response.content)
        (folder / f"{var}{k:02}.layers").write_bytes(data)
        print(var, k, flush=True)

    with ThreadPoolExecutor(5) as pool:
        list(pool.map(subset, missing))


def export(folder, out):
    manifest = json.loads((out / "manifest.json").read_text())
    assert manifest["run"] == folder.name
    steps = manifest["steps"]
    for var in "UV":
        fetch(folder, steps, var)
    coords = {}
    for h in messages(next(folder.glob("horizontal*grib2"))):
        name = ec.codes_get(h, "shortName")
        if name in ("tlon", "tlat"):
            coords[name] = ec.codes_get_values(h)

    # Average winds and layer heights in tenths of a degree.
    def key(x, y):
        return x + 1000 * y

    bins, ix = np.unique(
        key(np.floor(coords["tlon"] * 10), np.floor(coords["tlat"] * 10)),
        return_inverse=True,
    )
    counts = np.bincount(ix)

    def mean(v):
        return np.bincount(ix, weights=v) / counts

    half = {}
    for i, h in enumerate(messages(folder / "vertical_constants_icon-ch1-eps.grib2")):
        if i in LEVELS or i + 1 in LEVELS:
            half[i] = ec.codes_get_values(h)
    rows = [mean((half[layer - 1] + half[layer]) / 2000) for layer in LEVELS]
    for k in steps:
        winds = {}
        for var in "UV":
            path = folder / f"{var}{k:02}.grb"
            for h in messages(path if path.exists() else path.with_suffix(".layers")):
                level = ec.codes_get(h, "level")
                if level not in LEVELS:
                    continue
                info = [
                    ec.codes_get(h, f)
                    for f in (
                        "shortName",
                        "typeOfLevel",
                        "dataDate",
                        "dataTime",
                        "endStep",
                    )
                ]
                if info != [
                    var.lower(),
                    "generalVerticalLayer",
                    int(folder.name[:8]),
                    100 * int(folder.name[8:]),
                    k,
                ]:
                    raise ValueError((path, info))
                winds[level, var] = mean(ec.codes_get_values(h))
        rows.extend(winds[layer, v] for layer in LEVELS for v in "UV")
    values = np.column_stack(rows)
    assert np.isfinite(values).all() and np.abs(values).max() < 200
    dest = out / "wind"
    dest.mkdir(exist_ok=True)
    # Each occupied square stores its index, three heights and hourly U/V pairs (see wind_tiles).
    for tile in manifest["tiles"]:
        x, y = map(int, tile.split("_"))
        entries = []
        for cell in range(100):
            code = key(10 * x + cell % 10, 10 * y + cell // 10)
            n = np.searchsorted(bins, code)
            if n < len(bins) and bins[n] == code:
                entries.append([cell, *values[n]])
        assert entries
        (dest / (tile + ".bin")).write_bytes(wind_tiles.encode(entries))
    # Readers pick the row decoder from the manifest. Runs without it are float32.
    manifest["wind"] = wind_tiles.FORMAT
    (out / "manifest.json").write_text(json.dumps(manifest))
    print(len(bins), "wind profiles", len(steps), "hours")


if __name__ == "__main__":
    export(Path(sys.argv[1]), Path(sys.argv[2]))
