"""Build small tiled spectral and altitude-resolved CAMS forecast fields."""

import fcntl
import gzip
import json
import tempfile
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from pathlib import Path

import cdsapi
import eccodes as ec
import numpy as np
from fields import pack, publish, send

ROOT = Path(__file__).resolve().parents[1] / ".cache" / "cams"


PRESSURES = [1000, 950, 925, 900, 850, 800, 700, 600, 500, 400, 300, 250, 200, 150, 100]


def download(run, profiles=False):
    client = cdsapi.Client(
        url="https://ads.atmosphere.copernicus.eu/api",
        quiet=True,
        progress=False,
        retry_max=3,
        sleep_max=20,
    )
    products = (
        [
            ("surface", ["surface_geopotential"]),
            ("pl", ["aerosol_extinction_coefficient_532nm", "geopotential"]),
        ]
        if profiles
        else [
            ("aod", [f"total_aerosol_optical_depth_{nm}nm" for nm in [645, 550, 440]]),
            ("ext", ["aerosol_extinction_coefficient_532nm"]),
        ]
    )
    for kind, fields in products:
        path = ROOT / (run + kind + ".grib")
        if path.exists():
            continue
        req = dict(
            date=f"{run[:4]}-{run[4:6]}-{run[6:8]}",
            time=run[8:] + ":00",
            type="forecast",
            leadtime_hour=list(map(str, range(0, 61, 3))),
            variable=fields,
            data_format="grib",
        )
        if kind == "ext":
            req["model_level"] = ["137"]
        if kind == "surface":
            req["leadtime_hour"] = ["0"]
        if kind == "pl":
            req["pressure_level"] = list(map(str, PRESSURES))
        print(run, kind, flush=True)
        tmp = path.with_suffix(".part")
        client.retrieve("cams-global-atmospheric-composition-forecasts", req, str(tmp))
        tmp.replace(path)


def grids(run, kind):
    with (ROOT / (run + kind + ".grib")).open("rb") as f:
        while (g := ec.codes_grib_new_from_file(f)) is not None:
            try:

                def get(k):
                    return ec.codes_get(g, k)

                hour = get("endStep")
                if (
                    f"{get('dataDate')}{get('dataTime') // 100:02d}" != run
                    or hour % 3
                    or not 0 <= hour <= 60
                    or get("Ni") != 900
                    or get("Nj") != 451
                    or get("iScansNegatively")
                    or get("jPointsAreConsecutive")
                    or get("numberOfMissing")
                ):
                    raise ValueError("Unexpected CAMS grid or cycle")
                data = ec.codes_get_values(g).reshape(451, 900)
                if get("jScansPositively"):
                    data = data[::-1]
                data = np.roll(
                    data, round(get("longitudeOfFirstGridPointInDegrees") / 0.4), axis=1
                )
                yield hour // 3, get("paramId"), get("level"), data
            finally:
                ec.codes_release(g)


def decode(run):
    ids = [210224, 210207, 210221, 215181]
    array = np.full((21, 451, 900, 4), np.nan, dtype=np.float32)
    for kind in ["aod", "ext"]:
        for t, param, level, data in grids(run, kind):
            if param == 215181 and level != 137:
                raise ValueError("Unexpected CAMS surface level")
            array[t, :, :, ids.index(param)] = data
    array[:, :, :, 3] *= 1000  # extinction per kilometre
    if not np.isfinite(array).all() or array.min() < -0.001 or array.max() > 1000:
        raise ValueError("Incomplete or invalid aerosol fields")
    print("Ranges", array.min(axis=(0, 1, 2)), array.max(axis=(0, 1, 2)), flush=True)
    return np.round(np.log1p(np.maximum(0, array)) * 8192).astype("<u2")


def height_grid(ground, surface, heights, extinction):
    """Remap each column to MSL before any horizontal interpolation (km, km^-1)."""
    result = np.broadcast_to(surface, (33, *ground.shape)).copy()
    lower, base = ground, surface
    for upper, value in zip(heights, extinction):
        valid = upper > lower
        # Pressure levels beneath model orography contain extrapolated data.
        for j in range(max(0, int(lower.min() * 2)), min(33, int(upper.max() * 2) + 1)):
            z = j * 0.5
            weight = np.clip((z - lower) / np.maximum(0.0001, upper - lower), 0, 1)
            np.copyto(
                result[j],
                base + (value - base) * weight,
                where=valid & (z >= lower) & (z <= upper),
            )
        lower = np.where(valid, upper, lower)
        base = np.where(valid, value, base)
    for j in range(33):
        np.copyto(result[j], base, where=j * 0.5 > lower)
    return result


def profile_grid(run):
    [(t, param, _, ground)] = grids(run, "surface")
    if param != 129 or t != 0:
        raise ValueError("Expected CAMS surface geopotential")
    ground = (ground / 9806.65).astype("f4")
    surface = np.full((21, 451, 900), np.nan, "f4")
    for t, param, level, data in grids(run, "ext"):
        if param != 215181 or level != 137 or data.min() < -1e-6 or data.max() > 1:
            raise ValueError("Expected near-surface extinction")
        surface[t] = data * 1000
    fields = np.full((21, 2, len(PRESSURES), 451, 900), np.nan, "f4")
    for t, param, level, data in grids(run, "pl"):
        i = [129, 215181].index(param)
        fields[t, i, PRESSURES.index(level)] = data * (1000 if i else 1 / 9806.65)
    output = np.empty((21, 451, 900, 33), "u1")
    for t, (heights, ext) in enumerate(fields):
        if (
            not np.isfinite(heights).all()
            or not np.isfinite(ext).all()
            or not np.isfinite(surface[t]).all()
            or np.any(np.diff(heights, axis=0) <= 0)
            or ext.max() > 1000
            or ext.min() < -0.001
        ):
            raise ValueError(f"Bad CAMS profile at hour {3 * t}")
        if t and ext.max() <= 0:
            raise ValueError("Empty CAMS profile")
        values = height_grid(ground, surface[t], heights, ext)
        # Log encoding preserves weak free-tropospheric layers in one byte.
        output[t] = (
            np.rint(20 * np.log1p(1000 * np.maximum(0, values)))
            .clip(0, 255)
            .astype("u1")
            .transpose(1, 2, 0)
        )
    # Some runs initialise all 532 nm extinction fields to zero.
    if fields[0, 1].max() == 0:
        output[0] = output[1]
    return output


def tiles(data, folder, name="tiles"):
    dest = folder / name
    dest.mkdir(parents=True)
    for y in range(18):
        for x in range(36):
            block = data[:, y * 25 : y * 25 + 26][
                :, :, (x * 25 + np.arange(26)) % 900, :
            ]
            (dest / f"{x}_{y}.bin").write_bytes(
                gzip.compress(block.tobytes(), compresslevel=5, mtime=0)
            )


def update(run):
    download(run)
    with tempfile.TemporaryDirectory(dir=ROOT) as tmp:
        folder = Path(tmp) / run
        tiles(decode(run), folder)
        previous = json.loads(send("cams/latest.json") or "{}")
        state = dict(
            run=run,
            hours=60,
            minutes=180,
            version=1,
            profiles=previous.get("profiles", []),
        )
        (folder / "manifest.json").write_text(json.dumps(state))
        publish("cams", folder, state)


def publish_profiles(run):
    # Keep the existing tiles immutable for old viewers and archived studies.
    download(run, profiles=True)
    with tempfile.TemporaryDirectory(dir=ROOT) as tmp:
        folder = Path(tmp)
        tiles(profile_grid(run), folder, "2")
        prefix = f"cams/{run}/2/"

        def upload(part):
            paths = [
                p
                for p in (folder / "2").glob("*.bin")
                if int(p.stem.split("_")[0]) % 8 == part
            ]
            key = prefix + str(part) + ".pack"
            send(key, pack(paths))
            if send(prefix + paths[0].name) != paths[0].read_bytes():
                raise ValueError(key)
            return key

        with ThreadPoolExecutor(3) as pool:
            keys = list(pool.map(upload, range(8)))
        receipt = ROOT / "remote" / run
        receipt.parent.mkdir(parents=True, exist_ok=True)
        if not receipt.exists():
            receipt.write_text(
                json.dumps(
                    [f"cams/{run}/tiles/{i}.pack" for i in range(8)]
                    + [f"cams/{run}/manifest.json"]
                )
            )
        receipt.write_text(
            json.dumps(sorted(set(json.loads(receipt.read_text()) + keys)))
        )
        state = json.loads(send("cams/latest.json"))
        state["profiles"] = [
            r for r in state["runs"] if r == run or r in state.get("profiles", [])
        ]
        send("cams/latest.json", json.dumps(state).encode())
        if json.loads(send("cams/latest.json")) != state:
            raise RuntimeError("CAMS profile index verification failed")
        print("Published profiles", run, flush=True)


def main():
    now = datetime.now(timezone.utc) - timedelta(hours=9)
    run = now.replace(hour=now.hour // 12 * 12).strftime("%Y%m%d%H")
    runs = json.loads(send("cams/latest.json") or "{}").get("runs", [])
    for target in dict.fromkeys([run, "2026121300", "2026121412"]):
        if target not in runs and (
            target == run or len(runs) < 10 or target == "2026121300"
        ):
            update(target)
    index = json.loads(send("cams/latest.json"))
    for target in dict.fromkeys([run, "2026121300"]):
        if target in index["runs"] and target not in index.get("profiles", []):
            publish_profiles(target)
    for file in ROOT.glob("??????????*.grib"):
        if file.name[:10] not in [run, "2026121300"]:
            file.unlink()


if __name__ == "__main__":
    ROOT.mkdir(exist_ok=True, parents=True)
    with (ROOT / "lock").open("a") as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            raise SystemExit(0)
        main()
