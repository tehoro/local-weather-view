"""Tile a single ICON-CH1 control run for browser-side extraction."""

from pathlib import Path
import sys, gzip, json
import numpy as np
import eccodes as ec
from datetime import datetime, timedelta
import requests
from probe import collection, messages
from fetch_scene import batch
from temperature import encode_temperature


def fetch_temperature(folder, steps):
    """Request only available steps, allowing expired archives to work offline."""
    missing = [k for k in steps if not (folder / f"T{k:02}.grb").exists()]
    if not missing:
        return
    run = datetime.strptime(folder.name, "%Y%m%d%H")
    stamp = "%Y-%m-%dT%H:%M:%SZ"
    try:
        response = requests.post(
            "https://data.geo.admin.ch/api/stac/v1/search",
            json={
                "collections": [collection],
                "limit": 100,
                "forecast:variable": "T",
                "forecast:reference_datetime": run.strftime(stamp),
                "forecast:perturbed": False,
            },
            timeout=30,
        )
        response.raise_for_status()
        urls = {
            item["properties"]["datetime"]: next(iter(item["assets"].values()))["href"]
            for item in response.json()["features"]
        }
        jobs = []
        for k in missing:
            url = urls.get((run + timedelta(hours=k)).strftime(stamp))
            if url:
                jobs.append(((folder / f"T{k:02}.grb").resolve(), lambda u=url: u))
        batch("Temperature", jobs)
    except (requests.RequestException, RuntimeError) as exc:
        print(
            "Temperature download unavailable, using cached profiles where present",
            type(exc).__name__,
        )


def temperature_levels(folder, k, shape):
    # ICON uses the same top-down full levels as QS.
    temperature = np.empty(shape, dtype="u1")
    seen = set()
    valid = datetime.strptime(folder.name, "%Y%m%d%H") + timedelta(hours=k)
    for h in messages(folder / f"T{k:02}.grb"):
        level = ec.codes_get(h, "level")
        if (
            ec.codes_get(h, "shortName") != "t"
            or ec.codes_get(h, "units") != "K"
            or ec.codes_get(h, "dataDate") != int(folder.name[:8])
            or ec.codes_get(h, "dataTime") != int(folder.name[8:]) * 100
            or ec.codes_get(h, "validityDate") != int(valid.strftime("%Y%m%d"))
            or ec.codes_get(h, "validityTime") != valid.hour * 100
            or not 1 <= level <= 80
            or level in seen
        ):
            raise ValueError(f"Unexpected temperature field at step {k}")
        temperature[level - 1] = encode_temperature(ec.codes_get_values(h))
        seen.add(level)
    if len(seen) != 80:
        raise ValueError(f"Incomplete temperature profile at step {k}")
    return temperature


def export(folder, out, steps):
    def field(path):
        for h in messages(path):
            if path.name.startswith(("vertical", "horizontal")):
                pass
            elif (
                ec.codes_get(h, "dataDate"),
                ec.codes_get(h, "dataTime"),
                ec.codes_get(h, "endStep"),
            ) != (
                int(folder.name[:8]),
                100 * int(folder.name[8:]),
                int(path.stem[-2:]),
            ):
                raise ValueError(path.name)
            yield ec.codes_get_values(h).astype("f")

    def read(name):
        return next(field(folder / name))

    def fields(name):
        return np.stack(list(field(folder / name)))

    fetch_temperature(folder, steps)
    coords = {}
    for h in messages(next(folder.glob("horizontal*grib2"))):
        k = ec.codes_get(h, "shortName")
        if k in ("tlon", "tlat", "h", "lsm"):
            coords[k] = ec.codes_get_values(h)
    lon, lat = coords["tlon"], coords["tlat"]
    key = np.floor(lon).astype(int) + 100 * np.floor(lat).astype(int)
    order = np.argsort(key, kind="stable")
    tiles = {
        f"{int(lon[ix[0]] // 1)}_{int(lat[ix[0]] // 1)}": ix
        for ix in np.split(order, np.flatnonzero(np.diff(key[order])) + 1)
    }

    def write(prefix, arrays):
        dest = out / prefix
        dest.mkdir(parents=True, exist_ok=True)
        total = 0
        for name, ix in tiles.items():
            raw = b"".join(np.ascontiguousarray(a[..., ix]).tobytes() for a in arrays)
            data = gzip.compress(raw, compresslevel=3, mtime=0)
            (dest / (name + ".bin")).write_bytes(data)
            total += len(data)
        print(prefix, len(tiles), total, flush=True)

    z = fields("vertical_constants_icon-ch1-eps.grib2")
    assert z.shape == (81, len(lat))
    zc = (z[1:] + z[:-1]) * 0.5
    dz = z[:-1] - z[1:]
    rho = 1260 * np.exp(-zc / 8800)
    write(
        "grid",
        [
            lat.astype("<f4"),
            lon.astype("<f4"),
            np.rint(z[-1]).astype("<i2"),
            (coords["lsm"] > 0.5).astype("u1"),
            np.rint(zc).astype("<u2"),
        ],
    )
    for k in steps:

        def get(v):
            return read(f"{v}{k:02}")

        cloud = np.zeros_like(zc)
        for var in ("QC", "QI", "QS"):
            q = fields(f"{var}{k:02}.grb")
            assert q.shape == zc.shape
            q *= rho
            mass = (q * dz).sum(0) * 0.001
            q *= np.divide(
                get("T" + var), mass, out=np.ones_like(mass), where=mass > 0.0001
            ).clip(0.7, 1.3)
            if var != "QS":
                cloud += q * (0.23 if var == "QI" else 1)

        def encode(c):
            np.maximum(c, 0, out=c)
            return np.rint(np.log1p(c * 1e4) * 20).clip(0, 255).astype("u1")

        amount = get("SNOW_GSP")
        previous = read(f"SNOW_GSP{k - 1:02}") if k > 1 else np.zeros_like(amount)
        surface = np.stack(
            [
                get("T_2M") - 273.15,
                get("U_10M"),
                get("V_10M"),
                get("H_SNOW") * 100,
                get("SNOWC"),
                get("W_SNOW"),
                previous,
                amount,
            ]
        ).astype("<f2")
        arrays = [surface, encode(cloud), encode(q)]
        if (folder / f"T{k:02}.grb").exists():
            arrays.append(temperature_levels(folder, k, zc.shape))
        write(str(k), arrays)
    (out / "manifest.json").write_text(
        json.dumps(dict(run=folder.name, steps=steps, tiles=list(tiles)))
    )


if __name__ == "__main__":
    export(
        Path(sys.argv[1]),
        Path(sys.argv[2]),
        list(range(int(sys.argv[3]), int(sys.argv[4]) + 1)),
    )
