"""Publish a derived T+42 pair, never the source WRF files or run logs."""

import datetime as dt
import fcntl
import gzip
import hashlib
import json
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import time
import urllib.request
import zipfile

from export_wrf import ready

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / ".cache" / "publisher"
REPO = "tehoro/local-weather-view-nz"
SITE = "https://tehoro.github.io/local-weather-view-nz/"


def gh(*args):
    return subprocess.check_output(
        ["gh", *args, "--repo", REPO], text=True, timeout=1200
    ).strip()


def remote(path):
    with urllib.request.urlopen(
        SITE + path + "?check=" + str(time.time_ns()), timeout=30
    ) as r:
        return json.load(r)


def validate(folder):
    run = folder.name
    for km, minutes, nx, ny in [(1, 20, 145, 180), (5, 60, 261, 341)]:
        sub = folder / str(km)
        manifest = sub / "manifest.json"
        steps = list(range(2520 // minutes + 1))
        if json.loads(manifest.read_text()) != dict(
            run=run,
            km=km,
            minutes=minutes,
            nx=nx,
            ny=ny,
            size=24,
            interval=3,
            steps=steps,
        ):
            raise ValueError(manifest)
        yield manifest

        def check(name, size):
            path = sub / (name + ".bin")
            if len(gzip.decompress(path.read_bytes())) != size:
                raise ValueError(path)
            return path

        yield check("grid", 12 * nx * ny)
        for y in range(0, ny, 24):
            for x in range(0, nx, 24):
                n = min(24, nx - x) * min(24, ny - y)
                key = f"-{x}_{y}"
                yield check("s" + key, 40 * n * len(steps))
                for k in range(0, len(steps), 3):
                    yield check(str(k // 3) + key, 245 * n * min(3, len(steps) - k))


def publish(source, previous):
    run = source.name
    tag = "lwv-" + run
    print("Preparing", run, "after", previous, flush=True)
    title = "WRF " + run + " UTC · 42 hours"
    releases = json.loads(
        gh("release", "list", "--limit", "20", "--json", "tagName,isDraft,name")
    )
    existing = next((r for r in releases if r["tagName"] == tag), None)
    if existing is None or existing["isDraft"]:
        if existing and existing["name"] != title:
            raise RuntimeError("Unexpected draft for " + tag)
        with tempfile.TemporaryDirectory(dir=CACHE) as tmp:
            root = Path(tmp)
            subprocess.run(
                [sys.executable, str(ROOT / "tools/export_wrf.py"), str(source), tmp],
                check=True,
            )
            archive = root / "forecast.zip"
            with zipfile.ZipFile(archive, "w") as z:
                for path in validate(root / run):
                    z.write(path, path.relative_to(root))
            if archive.stat().st_size > 460_000_000:
                raise ValueError("Pages size budget exceeded")
            with archive.open("rb") as f:
                sha = hashlib.file_digest(f, "sha256").hexdigest()
            sums = root / "SHA256SUMS"
            sums.write_text(sha + "  forecast.zip\n")
            print("Validated bytes", archive.stat().st_size, sha, flush=True)
            if existing:
                # A network interruption during release create can leave a
                # partial draft. Only repair this publisher's unpublished pair.
                draft = json.loads(
                    gh("release", "view", tag, "--json", "assets,isDraft,body")
                )
                if (
                    not draft["isDraft"]
                    or not draft["body"].startswith(
                        "Local Weather View derived forecast."
                    )
                    or any(
                        a["name"] not in {"forecast.zip", "SHA256SUMS"}
                        for a in draft["assets"]
                    )
                ):
                    raise RuntimeError("Unexpected draft contents for " + tag)
                gh("release", "upload", tag, str(archive), str(sums), "--clobber")
                gh(
                    "release",
                    "edit",
                    tag,
                    "--draft=false",
                    "--prerelease",
                    "--latest=false",
                )
            else:
                gh(
                    "release",
                    "create",
                    tag,
                    str(archive),
                    str(sums),
                    "--prerelease",
                    "--latest=false",
                    "--title",
                    title,
                    "--notes",
                    "Local Weather View derived forecast. 1 km every 20 minutes and 5 km hourly. See README for credits.",
                )
    # Retry an interrupted upload or deployment without creating a second release.
    current = gh("release", "view", tag, "--json", "isDraft,assets")
    info = json.loads(current)
    if info["isDraft"] or sorted(a["name"] for a in info["assets"]) != [
        "SHA256SUMS",
        "forecast.zip",
    ]:
        raise RuntimeError("Incomplete release " + tag)
    try:
        already = remote("latest.json")["run"]
    except urllib.error.HTTPError as exc:
        if exc.code != 404 or previous != "2026121218":
            raise
        already = previous
    if already > run:
        raise RuntimeError("Refusing to roll back a newer forecast")
    if already != run:
        if already != previous:
            raise RuntimeError("Unexpected active cycle " + already)
        gh(
            "workflow",
            "run",
            "forecast.yml",
            "--ref",
            "main",
            "-f",
            "cycle=" + run,
            "-f",
            "previous=" + previous,
        )
        print("Deployment requested", run, flush=True)
    for _ in range(90):
        try:
            if remote("latest.json")["run"] == run:
                for km, mins in ((1, 20), (5, 60)):
                    m = remote(f"{run}/{km}/manifest.json")
                    if (
                        m["run"] != run
                        or m["minutes"] != mins
                        or m["steps"][-1] * mins != 2520
                    ):
                        raise ValueError("Incomplete public manifest")
                return
        except (OSError, ValueError, KeyError):
            pass
        time.sleep(12)
    raise RuntimeError("Deployment not verified")


def main(cycles):
    CACHE.mkdir(parents=True, exist_ok=True)
    with (CACHE / "lock").open("w") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        state = CACHE / "published"
        if state.exists():
            previous = state.read_text().strip()
        else:
            previous = remote("latest.json")["run"]
            if not re.fullmatch(r"\d{10}", previous):
                raise ValueError("Invalid public cycle")
            state.write_text(previous)
        for source in sorted(cycles.iterdir()):
            if (
                not re.fullmatch(r"\d{10}", source.name)
                or source.name <= previous
                or source.is_symlink()
            ):
                continue
            if not ready(source):
                continue
            publish(source, previous)
            previous = source.name
            stage = CACHE / "published.tmp"
            stage.write_text(previous)
            stage.replace(state)
            print(dt.datetime.now(dt.timezone.utc), "Verified", previous, flush=True)


if __name__ == "__main__":
    main(Path(sys.argv[1]))
