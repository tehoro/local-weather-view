"""Publish the fixed ICON-CH1 demonstration archive to R2.

The packs follow the live CH1 layout, so the forecast Worker serves them at
ch1/2026121300/. latest.json is never changed and fields.py never expires
this cycle. The manifest is uploaded last, after every tile reads back.

    .venv/bin/python tools/publish_archive.py dist/site/weather
"""

import json
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from fields import ARCHIVE, pack, send


def main(folder):
    folder = Path(folder)
    manifest = json.loads((folder / "manifest.json").read_text())
    if manifest["run"] != ARCHIVE:
        raise ValueError("Expected the " + ARCHIVE + " archive")
    prefix = "ch1/" + ARCHIVE + "/"
    bundles = {}
    for path in folder.glob("*/*.bin"):
        # Match the Worker's pack selection for CH1 tiles.
        x = int(path.stem.removeprefix("rain-").split("_")[0])
        key = prefix + path.parent.name + "/" + str(abs(x) % 8) + ".pack"
        bundles.setdefault(key, []).append(path)
    files = [path for paths in bundles.values() for path in paths]
    print("Uploading", len(bundles), "packs with", len(files), "tiles", flush=True)

    def upload(key):
        send(key, pack(bundles[key]))

    def check(path):
        if send(prefix + path.parent.name + "/" + path.name) != path.read_bytes():
            raise ValueError(path)

    with ThreadPoolExecutor(6) as pool:
        list(pool.map(upload, sorted(bundles)))
        print("Checking every tile", flush=True)
        list(pool.map(check, files))
    send(prefix + "manifest.json", (folder / "manifest.json").read_bytes())
    if json.loads(send(prefix + "manifest.json")) != manifest:
        raise ValueError("Manifest verification failed")
    print("Published", prefix, flush=True)


if __name__ == "__main__":
    main(sys.argv[1])
