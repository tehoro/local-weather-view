"""Build immutable MeteoSwiss ICON-CH1 control cycles for Local Weather View."""

import argparse
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
import fcntl
import gzip
import json
from pathlib import Path
import re
import shutil

import numpy as np
import requests
from requests.adapters import HTTPAdapter
from urllib3.util.retry import Retry

import export_area
import export_meteogram
import export_rain
import export_wind
import wind_tiles
from fetch_scene import batch
from probe import collection
from forecast_host import cycle_time, index, publish, commit, write_agent

PROJECT = Path(__file__).resolve().parents[1]
ROOT = PROJECT / ".cache/ch1"
ARCHIVE = "2026121300"
END = 33
CELLS = 1_147_980
STAC = "https://data.geo.admin.ch/api/stac/v1"
# The catalogue search is read-only, so retry it like a GET.
stac = requests.Session()
stac.mount("https://", HTTPAdapter(max_retries=Retry(
    total=4, backoff_factor=3, status_forcelist=[429, 500, 502, 503, 504], allowed_methods=None,
)))
VOLUME = "QC QI QS QR T".split()
SURFACE = (
    "TQC TQI TQS TQR W_SNOW SNOWC SNOW_GSP RAIN_GSP H_SNOW T_2M U_10M V_10M".split()
)


def catalog(run, variable):
    start = cycle_time(run)
    response = stac.post(
        STAC + "/search",
        json={
            "collections": [collection],
            "limit": 100,
            "forecast:variable": variable,
            "forecast:reference_datetime": start.strftime("%Y-%m-%dT%H:%M:%SZ"),
            "forecast:perturbed": False,
        },
        timeout=35,
    )
    response.raise_for_status()
    urls = {}
    for item in response.json()["features"]:
        props = item["properties"]
        if (
            props["forecast:perturbed"] is not False
            or props["forecast:variable"] != variable
            or datetime.fromisoformat(props["forecast:reference_datetime"]) != start
        ):
            raise ValueError("Unexpected STAC control metadata")
        delta = datetime.fromisoformat(props["datetime"]) - start
        step, remainder = divmod(delta, timedelta(hours=1))
        if remainder or step in urls:
            raise ValueError("Duplicate or fractional control hour")
        urls[step] = next(iter(item["assets"].values()))["href"]
    return urls


def available(run, hours):
    def check(v):
        return set(hours) <= catalog(run, v).keys()

    # Reject incomplete new cycles before any large downloads.
    if not check("QC"):
        return False
    with ThreadPoolExecutor(4) as pool:
        return all(pool.map(check, VOLUME[1:] + SURFACE + ["U", "V"]))


def download(folder, steps):
    constants = requests.get(STAC + "/collections/" + collection, timeout=30)
    constants.raise_for_status()
    assets = constants.json()["assets"]
    jobs = []
    for axis in ("horizontal", "vertical"):
        name = f"{axis}_constants_icon-ch1-eps.grib2"
        jobs.append((folder / name, lambda n=name: assets[n]["href"]))
    batch("Grid", jobs)

    def items(v):
        urls = catalog(folder.name, v)
        for step in steps:
            path = folder / (
                f"{v}{step:02}" + (".grb" if v in VOLUME + ["U", "V"] else "")
            )
            yield path, lambda u=urls[step]: u

    with ThreadPoolExecutor(4) as pool:
        groups = list(pool.map(lambda v: list(items(v)), VOLUME + SURFACE))
    batch("Control", [pair for group in zip(*groups) for pair in group])
    for var in "UV":
        try:
            export_wind.fetch(folder, steps, var)
        except ValueError:
            # A change of upstream GRIB packing invalidates fixed byte offsets.
            batch(
                "Full wind fallback",
                [
                    job
                    for job in items(var)
                    if not job[0].with_suffix(".layers").exists()
                ],
            )


def build(folder, stage, steps):
    stage.mkdir(parents=True)
    export_area.export(folder, stage, steps)
    export_meteogram.export(folder, stage, steps)
    export_rain.export(folder, stage, steps)
    export_wind.export(folder, stage)
    (stage / "README.txt").write_text(
        f"Derived MeteoSwiss ICON-CH1-EPS control forecast, {folder.name} UTC. "
        "CC BY 4.0 https://opendatadocs.meteoswiss.ch/general/terms-of-use\n"
    )


def validate(site, run, steps):
    folder = site / run
    manifest = json.loads((folder / "manifest.json").read_text())
    tiles = manifest["tiles"]
    if (
        manifest["run"] != run
        or manifest["steps"] != steps
        or not tiles
        or len(set(tiles)) != len(tiles)
    ):
        raise ValueError("Unmatched ICON-CH1 manifest")
    count = 0
    for tile in tiles:
        if not re.fullmatch(r"-?\d+_\d+", tile):
            raise ValueError("Invalid tile name")
        name = tile + ".bin"

        def size(key):
            return len(gzip.decompress((folder / key).read_bytes()))

        n, remainder = divmod(size("grid/" + name), 171)
        count += n
        try:
            wind = wind_tiles.decode(
                (folder / "wind" / name).read_bytes(), len(steps), manifest.get("wind")
            )
        except ValueError:
            wind = None
        if (
            remainder
            or not n
            or size("series/" + name) != n * 10 * len(steps)
            or wind is None
            or not np.isfinite(wind).all()
        ):
            raise ValueError(f"Incomplete grid, series or winds for {name}")
        for k in steps:
            if size(f"{k}/{name}") != n * 256 or size(f"{k}/rain-{name}") != n * 80:
                raise ValueError(f"Incomplete T+{k} forecast for {name}")
    # This is the same ICON-CH1 grid as the constant files and wind range reader.
    if count != CELLS:
        raise ValueError(f"Unexpected ICON-CH1 grid size {count}")


def candidates(now, every):
    base = now.replace(
        hour=now.hour // every * every, minute=0, second=0, microsecond=0
    )
    for ago in range(0, 24, every):
        yield (base - timedelta(hours=ago)).strftime("%Y%m%d%H")


def prune(root, keep):
    for path in root.iterdir():
        if (
            re.fullmatch(r"[0-9]{10}", path.name)
            and path.name > ARCHIVE
            and path.name not in keep
            and path.is_dir()
            and not path.is_symlink()
        ):
            shutil.rmtree(path)


def update(args):
    hours = args.sample_hours or END
    steps = list(range(1, hours + 1))
    base = ROOT / (f"sample-{hours}" if args.sample_hours else "routine")
    site, inputs = base / "site", base / "inputs"
    for path in [site, inputs]:
        path.mkdir(parents=True, exist_ok=True)
    last = index(site / "latest.json").get("run", ARCHIVE)
    if args.remote and last > ARCHIVE:
        publish(
            site,
            args.remote,
            model="ch1",
            root=ROOT,
            validate=validate,
            end=END,
            archive=ARCHIVE,
        )
    runs = (
        [args.run] if args.run else candidates(datetime.now(timezone.utc), args.every)
    )
    for run in runs:
        cycle_time(run)
        if run <= last:
            print("No newer cycle", flush=True)
            return
        if available(run, steps):
            break
    else:
        raise SystemExit(
            "No complete control forecast available, retaining previous run"
        )
    folder = inputs / run
    prune(inputs, {run})
    staging = base / "building"
    target = site / run
    if not target.exists():
        if shutil.disk_usage(base).free < (hours * 1_000_000_000 + 4_000_000_000):
            raise SystemExit("Insufficient disk space for ICON-CH1 build")
        print("Building", run, "T+1 to T+", hours, flush=True)
        staging.mkdir(exist_ok=True)
        prune(staging, set())
        download(folder, steps)
        build(folder, staging / run, steps)
        validate(staging, run, steps)
        (staging / run).rename(target)
    else:
        validate(site, run, steps)
    commit(site, run, hours, ARCHIVE)
    prune(site, {last, run})
    prune(inputs, set())
    print("Staged", target, flush=True)
    if args.remote:
        publish(
            site,
            args.remote,
            model="ch1",
            root=ROOT,
            validate=validate,
            end=END,
            archive=ARCHIVE,
        )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--every",
        type=int,
        choices=[3, 6, 12],
        default=12,
        help="UTC cycle spacing in hours, default 12",
    )
    parser.add_argument("--run", help="one exact UTC run as YYYYMMDDHH")
    parser.add_argument(
        "--sample-hours",
        type=int,
        choices=range(1, END),
        help="limited test only, separate output, no publication",
    )
    parser.add_argument("--remote", help="optional rclone remote:bucket/ch1")
    parser.add_argument(
        "--plist", action="store_true", help="write an inactive macOS LaunchAgent"
    )
    args = parser.parse_args()
    if args.sample_hours and args.remote:
        parser.error("A sample cannot be uploaded")
    if args.remote and not shutil.which("rclone"):
        parser.error("Install and configure rclone before selecting a remote")
    if args.plist and (args.run or args.sample_hours):
        parser.error("Only rolling updates can be scheduled")
    if not __debug__:
        parser.error("Run without -O to retain GRIB checks")
    ROOT.mkdir(parents=True, exist_ok=True)
    with (ROOT / "publisher.lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        if args.plist:
            arguments = ["--every", str(args.every)]
            if args.remote:
                arguments.extend(["--remote", args.remote])
            write_agent(
                model="ch1",
                root=ROOT,
                script=Path(__file__).resolve(),
                arguments=arguments,
            )
        else:
            update(args)


if __name__ == "__main__":
    main()
