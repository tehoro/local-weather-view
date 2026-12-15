"""Mirror verified 20-minute GitHub release parts into rolling R2 forecast tiles."""

import shutil
import subprocess
import tempfile

from assemble_nz import unpack
from fields import CACHE, ThreadPoolExecutor, fcntl, json, pack, re, send

ROOT = CACHE / "nzmirror"
REPO = "tehoro/local-weather-view-nz"


def mirror(run, end):
    if not __debug__ or not re.fullmatch(r"\d{10}", run) or not 30 <= end <= 54:
        raise ValueError(run)
    previous = json.loads(send("nz/latest.json") or "{}")
    runs = {
        previous[k]: previous[h]
        for k, h in [("run", "hours"), ("previous", "previousHours")]
        if previous.get(k)
    }
    if runs.get(run, 0) >= end:
        return
    source = ROOT / run
    source.mkdir(exist_ok=True)
    subprocess.run(
        [
            "gh",
            "release",
            "download",
            "lwv-" + run + "-20",
            "-R",
            REPO,
            "-D",
            str(source),
            "-p",
            "*.zip",
            "--skip-existing",
        ],
        check=True,
    )
    prefix = "nz/" + run + "/m20/"
    with tempfile.TemporaryDirectory(dir=ROOT) as tmp:
        out = ROOT / tmp
        unpack(source, out, run, end, True)
        keys = set()
        receipt = ROOT / (run + ".json")
        if receipt.exists():
            keys.update(json.loads(receipt.read_text()))
        bundles = {}
        for path in out.glob("*/*/*.bin"):
            if path.parent.parent.name not in ("chunks", f"h{end}"):
                continue
            part = path.stem.split("-")[0]
            if part == "s":
                part += str(int(path.stem.split("-")[1].split("_")[0]) % 13)
            key = prefix + str(path.parent.relative_to(out)) + "/" + part + ".pack"
            if key not in keys:
                bundles.setdefault(key, []).append(path)

        def upload(key):
            paths = bundles[key]
            send(key, pack(paths))
            test = paths[0]
            if send(prefix + str(test.relative_to(out))) != test.read_bytes():
                raise ValueError(key)

        print("Uploading NZ", run, end, len(bundles), flush=True)
        with ThreadPoolExecutor(5) as pool:
            list(pool.map(upload, bundles))
            keys.update(bundles)
            for km in [1, 5]:
                path = f"h{end}/{km}/manifest.json"
                send(prefix + path, (out / path).read_bytes())
                keys.add(prefix + path)
            receipt.write_text(json.dumps(sorted(keys)))
            runs[run] = end
            order = sorted(runs, reverse=True)
            state = dict(run=order[0], hours=runs[order[0]], minutes=20)
            if len(order) > 1:
                state.update(
                    previous=order[1], previousHours=runs[order[1]], previousMinutes=20
                )
            send("nz/latest.json", json.dumps(state).encode())
            if json.loads(send("nz/latest.json")) != state:
                raise ValueError("NZ pointer mismatch")
            print("Published", state, flush=True)
            for f in ROOT.glob("[0-9]" * 10 + ".json"):
                if f.stem in order[:2]:
                    continue
                old = json.loads(f.read_text())
                if any(not key.startswith("nz/" + f.stem + "/m20/") for key in old):
                    raise ValueError(f)
                list(pool.map(lambda key: send(key, False), old))
                f.unlink()
                if (ROOT / f.stem).is_dir():
                    shutil.rmtree(ROOT / f.stem)


if __name__ == "__main__":
    ROOT.mkdir(exist_ok=True)
    with (ROOT / "lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        state = json.loads((CACHE / "publisher/window.json").read_text())
        mirror(state["run"], state["hours"])
