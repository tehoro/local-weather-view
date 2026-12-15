"""Build small tiled spectral and near-ground CAMS forecast fields."""

import fcntl
import gzip
import json
import tempfile
from datetime import datetime, timedelta, timezone
from pathlib import Path

import cdsapi
import eccodes as ec
import numpy as np
from fields import publish, send

ROOT = Path(__file__).resolve().parents[1] / ".cache" / "cams"


def download(run):
    client = cdsapi.Client(
        url="https://ads.atmosphere.copernicus.eu/api",
        quiet=True,
        progress=False,
        retry_max=3,
        sleep_max=20,
    )
    for kind, fields in [
        ("aod", [f"total_aerosol_optical_depth_{nm}nm" for nm in [645, 550, 440]]),
        ("ext", ["aerosol_extinction_coefficient_532nm"]),
    ]:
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
        print(run, kind, flush=True)
        tmp = path.with_suffix(".part")
        client.retrieve("cams-global-atmospheric-composition-forecasts", req, str(tmp))
        tmp.replace(path)


def decode(run):
    ids = [210224, 210207, 210221, 215181]
    array = np.full((21, 451, 900, 4), np.nan, dtype=np.float32)
    for kind in ["aod", "ext"]:
        with (ROOT / (run + kind + ".grib")).open("rb") as f:
            while (g := ec.codes_grib_new_from_file(f)) is not None:
                try:

                    def get(k):
                        return ec.codes_get(g, k)

                    i = ids.index(get("paramId"))
                    hour = get("endStep")
                    if (
                        f"{get('dataDate')}{get('dataTime')//100:02d}" != run
                        or hour % 3
                        or (i == 3 and get("level") != 137)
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
                    # West to east starting at longitude zero.
                    array[hour // 3, :, :, i] = np.roll(
                        data,
                        round(get("longitudeOfFirstGridPointInDegrees") / 0.4),
                        axis=1,
                    )
                finally:
                    ec.codes_release(g)
    array[:, :, :, 3] *= 1000  # extinction per kilometre
    if not np.isfinite(array).all() or array.min() < -0.001 or array.max() > 1000:
        raise ValueError("Incomplete or invalid aerosol fields")
    print("Ranges", array.min(axis=(0, 1, 2)), array.max(axis=(0, 1, 2)), flush=True)
    return np.round(np.log1p(np.maximum(0, array)) * 8192).astype("<u2")


def tiles(data, folder):
    dest = folder / "tiles"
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
        state = dict(run=run, hours=60, minutes=180, version=1)
        (folder / "manifest.json").write_text(json.dumps(state))
        publish("cams", folder, state)


def main():
    now = datetime.now(timezone.utc) - timedelta(hours=9)
    run = now.replace(hour=now.hour // 12 * 12).strftime("%Y%m%d%H")
    runs = json.loads(send("cams/latest.json") or "{}").get("runs", [])
    for target in dict.fromkeys([run, "2026121300", "2026121412"]):
        if target not in runs and (
            target == run or len(runs) < 10 or target == "2026121300"
        ):
            update(target)
    for file in ROOT.glob("??????????*.grib"):
        if file.name[:10] not in [run, "2026121300"]:
            file.unlink()


if __name__ == "__main__":
    ROOT.mkdir(exist_ok=True, parents=True)
    with (ROOT / "lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        main()
