"""Publish complete T+30 to T+54 forecast hours, never the source WRF files or run logs."""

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

from export_wrf import horizon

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


def validate(folder, after, end):
    run = folder.name
    for km, minutes, nx, ny in [(1, 20, 145, 180), (5, 20, 261, 341)]:
        sub = folder / str(km)
        manifest = sub / "manifest.json"
        steps = list(range(end * 60 // minutes + 1))
        first = after * 60 // minutes + 1 if after else 0
        if json.loads(manifest.read_text()) != dict(
            run=run,
            km=km,
            minutes=minutes,
            nx=nx,
            ny=ny,
            size=24,
            interval=3,
            temperature=True,
            deltaHeight=True,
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
                yield check("s" + key, 40 * n * (len(steps) - first))
                for k in range(first // 3 * 3, len(steps), 3):
                    yield check(
                        str(k // 3) + key,
                        294 * n * (min(k + 3, len(steps)) - max(first, k)),
                    )


def upload(source, after, end):
    run = source.name
    tag = "lwv-" + run + "-20"
    tags = json.loads(gh("release", "list", "--limit", "20", "--json", "tagName"))
    if not any(r["tagName"] == tag for r in tags):
        if after:
            raise RuntimeError("Missing base release")
        gh(
            "release",
            "create",
            tag,
            "--prerelease",
            "--latest=false",
            "--title",
            "WRF " + run + " UTC",
            "--notes",
            "Local Weather View derived forecast. 1 km and 5 km every 20 minutes. See README for credits.",
        )
    info = json.loads(gh("release", "view", tag, "--json", "isDraft,body,assets"))
    if info["isDraft"] or not info["body"].startswith(
        "Local Weather View derived forecast."
    ):
        raise RuntimeError("Unexpected release " + tag)
    # An upload may have completed before a failed deployment or reboot.
    # Finish that exact extension first so every part has a single successor.
    for asset in info["assets"]:
        match = re.fullmatch(
            rf"part-{after:02d}-(\d\d)-[0-9a-f]{{64}}\.zip", asset["name"]
        )
        if match and asset["state"] == "uploaded":
            saved = int(match[1])
            if not after < saved <= end:
                raise RuntimeError("Unexpected pending forecast")
            return saved
    with tempfile.TemporaryDirectory(dir=CACHE) as tmp:
        root = Path(tmp)
        subprocess.run(
            [
                sys.executable,
                str(ROOT / "tools/export_wrf.py"),
                str(source),
                tmp,
                str(end),
                str(after),
            ],
            check=True,
        )
        archive = root / "forecast.zip"
        with zipfile.ZipFile(archive, "w") as z:
            for path in validate(root / run, after, end):
                z.write(path, path.relative_to(root))
        with archive.open("rb") as f:
            sha = hashlib.file_digest(f, "sha256").hexdigest()
        part = archive.rename(root / f"part-{after:02d}-{end:02d}-{sha}.zip")
        print("Validated", run, after, end, part.stat().st_size, sha, flush=True)
        gh("release", "upload", tag, str(part))
    return end


def verify(run, end):
    for km, mins in ((1, 20), (5, 20)):
        m = remote(f"{run}/m20/h{end}/{km}/manifest.json")
        if (
            m["run"] != run
            or m["minutes"] != mins
            or not m.get("deltaHeight")
            or m.get("surfaceHours") != end
            or m["steps"] != list(range(end * 60 // mins + 1))
        ):
            raise ValueError("Incomplete public manifest")


def publish(source, index, end):
    run = source.name
    extending = run == index["run"]
    after = index["hours"] if extending else 0
    prev = index.get("previous") if extending else index["run"]
    prevhours = index.get("previousHours") if extending else index["hours"]
    end = upload(source, after, end)
    args = [
        "workflow",
        "run",
        "forecast.yml",
        "--ref",
        "main",
        "-f",
        "cycle=" + run,
        "-f",
        f"hours={end}",
    ]
    if prev:
        args.extend(["-f", "previous=" + prev, "-f", f"previousHours={prevhours}"])
    if remote("latest.json") != index:
        raise RuntimeError(
            "Public forecast changed during preparation. Rechecking next pass."
        )
    gh(*args)
    print("Deployment requested", run, end, flush=True)
    for _ in range(90):
        time.sleep(12)
        try:
            current = remote("latest.json")
            if current["run"] == run and current.get("hours") == end:
                verify(run, end)
                return end
        except (OSError, ValueError, KeyError):
            pass
    raise RuntimeError("Deployment not verified")


def main(cycles):
    CACHE.mkdir(parents=True, exist_ok=True)
    with (CACHE / "lock").open("w") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        state = CACHE / "window.json"
        local = (
            json.loads(state.read_text()) if state.exists() else dict(run="", hours=0)
        )
        # Prefer the newest eligible cycle. A newer run below T+30 must
        # not block extensions of the active run.
        for source in sorted(cycles.iterdir(), reverse=True):
            if (
                not re.fullmatch(r"\d{10}", source.name)
                or source.is_symlink()
                or not source.is_dir()
            ):
                continue
            if (source.name, 54) <= (local["run"], local["hours"]):
                break
            end = horizon(source)
            if not end or (source.name, end) <= (local["run"], local["hours"]):
                continue
            index = remote("latest.json")
            run, hours = index["run"], index["hours"]
            if (
                not re.fullmatch(r"\d{10}", run)
                or not 30 <= hours <= 54
                or (run, hours) < (local["run"], local["hours"])
            ):
                raise RuntimeError("Invalid or stale public index")
            if (source.name, end) > (run, hours):
                hours = publish(source, index, end)
                run = source.name
            else:
                verify(run, hours)
            stage = CACHE / "window.tmp"
            stage.write_text(json.dumps(dict(run=run, hours=hours)))
            stage.replace(state)
            print(dt.datetime.now(dt.timezone.utc), "Verified", run, hours, flush=True)
            return


if __name__ == "__main__":
    main(Path(sys.argv[1]))
