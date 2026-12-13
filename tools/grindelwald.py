"""Build a requested contiguous set of ICON hours. Run from the repository root."""

from datetime import datetime, timezone
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import argparse, os, subprocess, sys
from time import monotonic
from fetch_scene import constants, terrain, forecast, root
from terrain import make


def build(cycle, first, last):
    run = datetime.strptime(cycle, "%Y%m%d%H").replace(tzinfo=timezone.utc)
    if (
        len(cycle) != 10
        or run.hour % 3
        or not 1 <= first <= last <= 33
        or last - first > 10
    ):
        raise ValueError(
            "Choose a three-hour UTC cycle and one to eleven steps within 1–33"
        )
    steps = list(range(first, last + 1))
    work = root / cycle / f"g{first}-{last}"
    work.mkdir(parents=True, exist_ok=True)
    dem = root / "terrain"

    def prepare():
        if not (dem / "base.txt").is_file():
            terrain()
            dem.mkdir(exist_ok=True)
            make(root / "dem", dem)

    start = monotonic()
    with ThreadPoolExecutor(1) as pool:
        elevations = pool.submit(prepare)
        constants(run)
        for k in steps:
            forecast(run, k)
        elevations.result()
    print("Inputs ready", round(monotonic() - start, 2), "s")
    env = dict(
        os.environ,
        LWV_SCENE="grindelwald",
        LWV_RUN=cycle,
        LWV_STEPS=",".join(map(str, steps)),
    )
    for name in ("grid", "snowline", "pack_icon", "metadata"):
        subprocess.run(
            [sys.executable, Path(__file__).resolve().with_name(name + ".py")],
            cwd=work,
            env=env,
            check=True,
        )
    subprocess.run(["node", "tools/build.mjs", work / "site"], check=True)
    print("Ready in", round(monotonic() - start, 2), "s")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("run", help="UTC YYYYMMDDHH")
    parser.add_argument("step", type=int)
    parser.add_argument("--through", type=int)
    args = parser.parse_args()
    build(args.run, args.step, args.through if args.through is not None else args.step)
