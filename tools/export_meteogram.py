"""Compact site time series aligned with the per-degree ICON grid tiles."""

import gzip
import json
from pathlib import Path
import sys

import eccodes as ec
import numpy as np
from probe import messages


def export(folder, out, steps):
    coords = {}
    for h in messages(next(folder.glob("horizontal*grib2"))):
        name = ec.codes_get(h, "shortName")
        if name in ("tlat", "tlon"):
            coords[name] = ec.codes_get_values(h)
    lat, lon = coords["tlat"], coords["tlon"]
    key = np.floor(lon).astype(int) + 100 * np.floor(lat).astype(int)
    order = np.argsort(key, kind="stable")

    def get(var, k):
        if k == 0 and var.endswith("_GSP"):
            return np.zeros_like(lat)
        for h in messages(folder / f"{var}{k:02}"):
            assert ec.codes_get(h, "dataDate") == int(folder.name[:8])
            assert ec.codes_get(h, "dataTime") == 100 * int(folder.name[8:])
            assert ec.codes_get(h, "endStep") == k
            if var.endswith("_GSP"):
                assert ec.codes_get(h, "startStep") == 0
                assert ec.codes_get(h, "stepType") == "accum"
            return ec.codes_get_values(h)
        raise ValueError(var)

    fields = []
    for k in steps:
        # Difference the accumulations before rounding to binary16.
        fields.extend(
            np.asarray(x, dtype="<f2")
            for x in [
                get("T_2M", k) - 273.15,
                get("U_10M", k),
                get("V_10M", k),
                *[
                    np.maximum(0, get(v, k) - get(v, k - 1))
                    for v in ("RAIN_GSP", "SNOW_GSP")
                ],
            ]
        )
    dest = out / "series"
    dest.mkdir(exist_ok=True)
    for ix in np.split(order, np.flatnonzero(np.diff(key[order])) + 1):
        name = f"{int(lon[ix[0]] // 1)}_{int(lat[ix[0]] // 1)}.bin"
        grid = gzip.decompress((out / "grid" / name).read_bytes())
        assert np.array_equal(
            np.frombuffer(grid, "<f4", 2 * len(ix)),
            np.r_[lat[ix], lon[ix]].astype("<f4"),
        )
        raw = b"".join(a[ix].tobytes() for a in fields)
        (dest / name).write_bytes(gzip.compress(raw, compresslevel=3, mtime=0))
    print("Exported", len(steps), "hours", len(lat), "cells")


if __name__ == "__main__":
    folder, out = map(Path, sys.argv[1:])
    manifest = json.loads((out / "manifest.json").read_text())
    assert folder.name == manifest["run"]
    export(folder, out, manifest["steps"])
