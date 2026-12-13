from geo import steps, cycle
import numpy as np
import eccodes as e, gzip
from scipy.spatial import Delaunay
from pathlib import Path

g = np.load("grid.npz")
idx = g["idx"]


def read(name):
    data = []
    with open("../" + name, "rb") as f:
        while h := e.codes_grib_new_from_file(f):
            if not name.startswith("vertical"):
                assert [
                    e.codes_get(h, a) for a in ["dataDate", "dataTime", "endStep"]
                ] == [
                    int(cycle[:8]),
                    int(cycle[8:]) * 100,
                    int(name.split(".")[0][-2:]),
                ]
            if name.endswith(".grb"):
                assert e.codes_get(h, "level") == len(data) + 1
            data.append(e.codes_get_values(h)[idx])
            e.codes_release(h)
    return np.array(data, dtype="f")


z = read("vertical_constants_icon-ch1-eps.grib2") * 0.001
zc = 0.5 * (z[1:] + z[:-1])
rho = 1.26 * np.exp(-zc / 8.8)
Z = np.r_[np.arange(80) * 0.1, 8 + np.arange(41) * 0.2]
Y, X = np.indices((64, 64))
tgt = np.c_[X.ravel() - 32, Y.ravel() - 32]
tr = Delaunay(np.c_[g["X"], g["Y"]])
ids = tr.find_simplex(tgt)
missing = ids < 0
if missing.any():
    if not __import__("os").environ.get("LWV_LOCATION"):
        raise ValueError("Incomplete weather grid")
    Path("partial").touch()
    ids[missing] = 0
t = tr.transform[ids]
w = np.einsum("ijk,ik->ij", t[:, :2], tgt - t[:, 2])
w = np.c_[w, 1 - w.sum(1)]
w[missing] = 0


def grid(c):
    f = np.stack([np.interp(Z, h[::-1], v[::-1]) for h, v in zip(zc.T, c.T)])
    f[Z < z[-1, :, None]] = 0
    return np.einsum("ijk,ij->ki", f[tr.simplices[ids]], w).reshape(121, 64, 64)


def field(k):
    c = np.zeros_like(zc)
    has_rain = Path(f"../QR{k:02}.grb").exists() and Path(f"../TQR{k:02}").exists()
    for var in ["QC", "QI", "QS", "QR"] if has_rain else ["QC", "QI", "QS"]:
        q = read(f"{var}{k:02}.grb")
        assert q.shape == zc.shape
        col = read(f"T{var}{k:02}")[0]
        dens = q * rho * 1000
        agg = (dens * (z[:-1] - z[1:])).sum(0)
        factor = np.divide(col, agg, out=np.ones_like(col), where=agg > 0.0001).clip(
            0.7, 1.3
        )
        if var == "QR":
            rainair = dens * factor
        elif var == "QS":
            snowair = dens * factor
        else:
            c += dens * factor * (0.23 if var == "QI" else 1)
    out = np.stack([grid(c), grid(snowair)], axis=-1)
    snow = read(f"SNOWC{k:02}")[0] / 100
    base = np.einsum("ij,ij->i", snow[tr.simplices[ids]], w).reshape(64, 64)
    surf = np.concatenate([base[None], np.load(f"lines{k}.npy")]).astype("f2")
    surf[:, missing.reshape(64, 64)] = 0
    assert np.isfinite(out).all() and np.isfinite(surf).all()
    raw = (
        np.round(np.log1p(np.maximum(0, out) * 1e4) * 20)
        .clip(0, 255)
        .astype("u1")
        .tobytes()
        + surf.tobytes()
    )
    if has_rain:
        rain = grid(rainair)
        assert np.isfinite(rain).all()
        raw += (
            np.rint(np.log1p(np.maximum(0, rain) * 1e4) * 20)
            .clip(0, 255)
            .astype("u1")
            .tobytes()
        )
    Path(f"site/h{steps.index(k)}.gz").write_bytes(gzip.compress(raw, mtime=0))
    print("Packed forecast step", k)


Path("site").mkdir(exist_ok=True)
for k in steps:
    field(k)
