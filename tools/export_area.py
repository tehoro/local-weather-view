"""Tile a single ICON-CH1 control run for browser-side extraction."""

from pathlib import Path
import sys, gzip, json
import numpy as np
import eccodes as ec
from probe import messages


def export(folder, out, steps):
    def field(path):
        for h in messages(path):
            if path.name.startswith(("vertical", "horizontal")):
                pass
            elif (
                ec.codes_get(h, "dataDate"),
                ec.codes_get(h, "dataTime"),
                ec.codes_get(h, "endStep"),
            ) != (
                int(folder.name[:8]),
                100 * int(folder.name[8:]),
                int(path.stem[-2:]),
            ):
                raise ValueError(path.name)
            yield ec.codes_get_values(h).astype("f")

    def read(name):
        return next(field(folder / name))

    def fields(name):
        return np.stack(list(field(folder / name)))

    coords = {}
    for h in messages(next(folder.glob("horizontal*grib2"))):
        k = ec.codes_get(h, "shortName")
        if k in ("tlon", "tlat", "h", "lsm"):
            coords[k] = ec.codes_get_values(h)
    lon, lat = coords["tlon"], coords["tlat"]
    key = np.floor(lon).astype(int) + 100 * np.floor(lat).astype(int)
    order = np.argsort(key, kind="stable")
    tiles = {
        f"{int(lon[ix[0]] // 1)}_{int(lat[ix[0]] // 1)}": ix
        for ix in np.split(order, np.flatnonzero(np.diff(key[order])) + 1)
    }

    def write(prefix, arrays):
        dest = out / prefix
        dest.mkdir(parents=True, exist_ok=True)
        total = 0
        for name, ix in tiles.items():
            raw = b"".join(np.ascontiguousarray(a[..., ix]).tobytes() for a in arrays)
            data = gzip.compress(raw, compresslevel=3, mtime=0)
            (dest / (name + ".bin")).write_bytes(data)
            total += len(data)
        print(prefix, len(tiles), total, flush=True)

    z = fields("vertical_constants_icon-ch1-eps.grib2")
    assert z.shape == (81, len(lat))
    zc = (z[1:] + z[:-1]) * 0.5
    dz = z[:-1] - z[1:]
    rho = 1260 * np.exp(-zc / 8800)
    write(
        "grid",
        [
            lat.astype("<f4"),
            lon.astype("<f4"),
            np.rint(z[-1]).astype("<i2"),
            (coords["lsm"] > 0.5).astype("u1"),
            np.rint(zc).astype("<u2"),
        ],
    )
    for k in steps:

        def get(v):
            return read(f"{v}{k:02}")

        cloud = np.zeros_like(zc)
        for var in ("QC", "QI", "QS"):
            q = fields(f"{var}{k:02}.grb")
            assert q.shape == zc.shape
            q *= rho
            mass = (q * dz).sum(0) * 0.001
            q *= np.divide(
                get("T" + var), mass, out=np.ones_like(mass), where=mass > 0.0001
            ).clip(0.7, 1.3)
            if var != "QS":
                cloud += q * (0.23 if var == "QI" else 1)

        def encode(c):
            np.maximum(c, 0, out=c)
            return np.rint(np.log1p(c * 1e4) * 20).clip(0, 255).astype("u1")

        amount = get("SNOW_GSP")
        previous = read(f"SNOW_GSP{k - 1:02}") if k > 1 else np.zeros_like(amount)
        surface = np.stack(
            [
                get("T_2M") - 273.15,
                get("U_10M"),
                get("V_10M"),
                get("H_SNOW") * 100,
                get("SNOWC"),
                get("W_SNOW"),
                previous,
                amount,
            ]
        ).astype("<f2")
        write(str(k), [surface, encode(cloud), encode(q)])
    (out / "manifest.json").write_text(
        json.dumps(dict(run=folder.name, steps=steps, tiles=list(tiles)))
    )


if __name__ == "__main__":
    export(
        Path(sys.argv[1]),
        Path(sys.argv[2]),
        list(range(int(sys.argv[3]), int(sys.argv[4]) + 1)),
    )
