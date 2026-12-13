"""Package instantaneous QR for the archived grid. Units after decoding are g/m³."""

import gzip
import json
from pathlib import Path
import sys

import eccodes as ec
import numpy as np
from probe import messages


def export(folder, out, steps):
    manifest = json.loads((out / "manifest.json").read_text())
    if folder.name != manifest["run"] or not set(steps) <= set(manifest["steps"]):
        raise ValueError("Rain must match the archived forecast")
    coords = {}
    for h in messages(next(folder.glob("horizontal*grib2"))):
        name = ec.codes_get(h, "shortName")
        if name in ("tlat", "tlon"):
            coords[name] = ec.codes_get_values(h)
    lat, lon = coords["tlat"], coords["tlon"]
    key = np.floor(lon).astype(int) + 100 * np.floor(lat).astype(int)
    order = np.argsort(key, kind="stable")
    tiles = {}
    for ix in np.split(order, np.flatnonzero(np.diff(key[order])) + 1):
        name = f"{int(lon[ix[0]] // 1)}_{int(lat[ix[0]] // 1)}.bin"
        grid = gzip.decompress((out / "grid" / name).read_bytes())
        assert np.array_equal(
            np.frombuffer(grid, "<f4", 2 * len(ix)),
            np.r_[lat[ix], lon[ix]].astype("<f4"),
        )
        tiles[name] = ix
    z = np.stack(
        [
            ec.codes_get_values(h).astype("f")
            for h in messages(folder / "vertical_constants_icon-ch1-eps.grib2")
        ]
    )
    assert z.shape == (81, len(lat))
    dz = z[:-1] - z[1:]
    rho = 1260 * np.exp(-(z[1:] + z[:-1]) / 17600)
    del z

    def read(name, k):
        for j, h in enumerate(
            messages(folder / f"{name}{k:02}{'.grb' if name == 'QR' else ''}")
        ):
            assert ec.codes_get(h, "dataDate") == int(folder.name[:8])
            assert ec.codes_get(h, "dataTime") == 100 * int(folder.name[8:])
            assert (
                ec.codes_get(h, "endStep") == k
                and ec.codes_get(h, "stepType") == "instant"
            )
            if name == "QR":
                assert ec.codes_get(h, "level") == j + 1
            yield ec.codes_get_values(h).astype("f")

    for k in steps:
        q = np.stack(list(read("QR", k)))
        assert q.shape == rho.shape and np.isfinite(q).all()
        q *= rho
        mass = (q * dz).sum(0) * 0.001
        total = next(read("TQR", k))
        q *= np.divide(total, mass, out=np.ones_like(mass), where=mass > 0.0001).clip(
            0.7, 1.3
        )
        encoded = (
            np.rint(np.log1p(np.maximum(0, q) * 1e4) * 20).clip(0, 255).astype("u1")
        )
        nbytes = 0
        for name, ix in tiles.items():
            data = gzip.compress(encoded[:, ix].tobytes(), compresslevel=3, mtime=0)
            (out / str(k) / ("rain-" + name)).write_bytes(data)
            nbytes += len(data)
        print(k, "max g/m³", q.max(), "bytes", nbytes, flush=True)
        del q


if __name__ == "__main__":
    folder, out = map(Path, sys.argv[1:3])
    steps = (
        list(map(int, sys.argv[3:]))
        or json.loads((out / "manifest.json").read_text())["steps"]
    )
    export(folder, out, steps)
