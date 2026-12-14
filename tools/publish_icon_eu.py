"""Stage DWD ICON-EU cycles, with opt-in publication to dedicated storage."""

import argparse
import fcntl
from pathlib import Path
import re
import shutil

from export_icon_eu import export, validate
from forecast_host import commit, cycle_time, index, publish, write_agent
from icon_eu_source import Source, latest

ROOT = Path(__file__).resolve().parents[1] / ".cache/icon-eu"
END = 36


def prune(directory, keep):
    for folder in directory.iterdir():
        if (
            re.fullmatch(r"[0-9]{10}", folder.name)
            and folder.is_dir()
            and not folder.is_symlink()
            and folder.name not in keep
        ):
            shutil.rmtree(folder)


def update(args):
    if args.sample_hours and args.remote:
        raise ValueError("A sample cannot be published")
    hours = args.sample_hours or END
    base = ROOT / (f"smoke-{hours}" if args.sample_hours else "routine")
    inputs, site = base / "inputs", base / "site"
    for path in [inputs, site]:
        path.mkdir(parents=True, exist_ok=True)
    current = index(site / "latest.json").get("run")

    def upload():
        if args.remote:
            publish(
                site, args.remote, model="eu", root=ROOT, validate=validate, end=END
            )

    if current:
        upload()  # retry interrupted remote uploads even if DWD has no newer cycle
    cycle = args.run or latest(hours, args.every)
    if cycle_time(cycle).hour % 3:
        raise ValueError("Expected a 3-hourly UTC DWD cycle")
    if current and cycle <= current:
        print("No newer ICON-EU cycle", current)
        return
    source = Source(inputs, cycle)
    target = site / cycle
    staging = base / "building"
    scratch = base / "scratch"
    steps = list(range(1, hours + 1))
    if not target.exists():
        prune(inputs, {cycle})
        for directory in (staging, scratch):
            if directory.exists():
                shutil.rmtree(directory)
        if shutil.disk_usage(base).free < hours * 250_000_000 + 1_000_000_000:
            raise RuntimeError("Insufficient space for ICON-EU staging")
        export(source, staging / cycle, scratch, hours)
        validate(staging, cycle, steps)
        (staging / cycle).rename(target)
    else:
        validate(site, cycle, steps)
    commit(site, cycle, hours)
    if scratch.exists():
        shutil.rmtree(scratch)
    prune(site, {cycle, current})
    prune(inputs, set())
    print("Staged", target)
    upload()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--every",
        choices=[3, 6, 12],
        type=int,
        default=6,
        help="UTC cycle spacing in hours",
    )
    parser.add_argument("--run", help="Exact UTC cycle YYYYMMDDHH")
    parser.add_argument(
        "--sample-hours",
        type=int,
        choices=range(1, END),
        help="Short local test in a separate tree",
    )
    parser.add_argument(
        "--remote", help="Optional dedicated rclone path, e.g. store:bucket/eu"
    )
    parser.add_argument(
        "--plist", action="store_true", help="Prepare an inactive macOS LaunchAgent"
    )
    args = parser.parse_args()
    if args.sample_hours and args.remote:
        parser.error("A sample cannot be published")
    if args.plist and (args.run or args.sample_hours):
        parser.error("Only rolling forecasts can be scheduled")
    if args.remote and not shutil.which("rclone"):
        parser.error("Install and configure rclone before selecting a remote")
    ROOT.mkdir(exist_ok=True, parents=True)
    with (ROOT / "publisher.lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        if args.plist:
            flags = ["--every", str(args.every)]
            if args.remote:
                flags.extend(["--remote", args.remote])
            write_agent(
                model="eu", root=ROOT, script=Path(__file__).resolve(), arguments=flags
            )
        else:
            update(args)


if __name__ == "__main__":
    main()
