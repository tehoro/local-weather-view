"""Build the site's forecast assets on a fresh hosted runner."""

import argparse
import gzip
import json
import tempfile
from datetime import datetime, timezone
from pathlib import Path
from types import SimpleNamespace

from fields import publish, send


def compare(model, folder, groups, sample="*.bin"):
    for group in groups:
        path = min((folder / group).glob(sample))
        key = f"{model}/{folder.name}/{group}/{path.name}"
        local = path.read_bytes()
        remote = send(key)
        if local.startswith(b"\x1f\x8b"):
            local, remote = gzip.decompress(local), gzip.decompress(remote)
        if model == "cams":
            # Linux and macOS float32 log1p can fall on opposite sides of
            # a rounding boundary. Report the magnitude and frequency.
            import numpy as np

            dtype = "<u2" if group == "tiles" else "u1"
            a = np.frombuffer(local, dtype).astype("i4")
            b = np.frombuffer(remote, dtype).astype("i4")
            if a.shape != b.shape or not a.size:
                raise ValueError("Tile shape mismatch " + key)
            delta = np.abs(a - b)
            print(
                key,
                "max delta",
                delta.max(),
                "changed",
                np.count_nonzero(delta),
                "of",
                a.size,
            )
            if delta.max() > 1 or np.count_nonzero(delta) > a.size * 0.001:
                raise ValueError("Aerosol mismatch " + key)
        elif local != remote:
            raise ValueError("Tile mismatch " + key)
        print("Matched", key)


def main(model, trial):
    current = json.loads(send(model + "/latest.json") or "{}").get("run", "")
    if model == "cams":
        import cams

        cams.ROOT.mkdir(parents=True, exist_ok=True)
        cams.main()
        if trial:
            run = json.loads(send("cams/latest.json"))["run"]
            with tempfile.TemporaryDirectory() as tmp:
                folder = Path(tmp) / run
                cams.download(run)
                cams.download(run, profiles=True)
                cams.tiles(cams.decode(run), folder)
                cams.tiles(cams.profile_grid(run), folder, "2")
                for tile in ("3_10.bin", "27_2.bin", "0_14.bin", "17_4.bin"):
                    compare(model, folder, ["tiles", "2"], tile)
        return

    if model == "iconz":
        import icon_nz as source

        au_current = json.loads(send("iconau/latest.json") or "{}").get("run", "")
        current = min(current, au_current)
        run = source.latest(source.END, 12)
    elif model == "eu":
        import publish_icon_eu as source

        run = source.latest(source.END, 12)
    else:
        import publish_ch1 as source

        for run in source.candidates(datetime.now(timezone.utc), 12):
            if run <= current or source.available(run, range(1, source.END + 1)):
                break
        else:
            raise RuntimeError("No complete Swiss cycle")
    if run < current or (run == current and not trial):
        print(model, "Already published", current)
        return
    source.update(SimpleNamespace(run=run, sample_hours=None, every=12, remote=None))
    site = source.ROOT / "routine/site"
    publish_site(model, site, run, source.END)
    if model == "iconz":
        publish_site("iconau", source.AU_SITE, run, source.END)


def publish_site(model, site, run, end):
    state = json.loads((site / "latest.json").read_text())
    if state["run"] != run or state["hours"] != end:
        raise ValueError(state)
    publish(model, site / run, state)
    compare(model, site / run, ["grid", "1", str(end), "series", "wind"])


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("model", choices=["iconz", "eu", "ch1", "cams"])
    parser.add_argument("--trial", action="store_true", help="Rebuild even if current")
    args = parser.parse_args()
    main(args.model, args.trial)
