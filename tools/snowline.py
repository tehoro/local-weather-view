from geo import a, b, lat, lon, scale, steps
import numpy as np
import glob, eccodes as e
from scipy.ndimage import uniform_filter
from scipy.spatial import cKDTree


def fields(name):
    with open(name, "rb") as f:
        while h := e.codes_grib_new_from_file(f):
            yield e.codes_get(h, "shortName"), e.codes_get_values(h)
            e.codes_release(h)


d = {
    k: v
    for k, v in fields(glob.glob("../horizontal*")[0])
    if k in ("h", "lsm", "tlon", "tlat")
}
x = (d["tlon"] - lon) * scale
y = (d["tlat"] - lat) * 111.16
Y, X = np.mgrid[-325:326, -325:326]
dist, ix = cKDTree(np.c_[x * a + y * b, -x * b + y * a]).query(
    np.c_[X.ravel(), Y.ravel()]
)
ix = ix.reshape(X.shape)
z = d["h"][ix]
valid = (dist.reshape(X.shape) < 1.5) & (d["lsm"][ix] > 0.5) & (z >= 0) & (z < 7000)


def avg(a):
    return uniform_filter(a.astype(float), size=9)


def moments(mask):
    n = avg(mask)
    m = avg(mask * z) / np.maximum(n, 1e-9)
    return n, m, np.sqrt(np.maximum(0, avg(mask * z * z) / np.maximum(n, 1e-9) - m * m))


for k in steps:
    sd = next(fields(f"../W_SNOW{k:02}"))[1][ix]
    ns, zs, ss = moments(valid & (sd >= 5))
    nb, zb, sb = moments(valid & (sd <= 0.5))
    evidence = (
        (ns >= 0.08) & (nb >= 0.08) & (zs - zb > 300) & (zs - zb > ss + sb) & valid
    )
    wt = avg(evidence)
    strength = np.clip(wt / 0.5, 0, 1) * valid
    line = avg(evidence * (zs + zb) / 2000) / np.maximum(wt, 1e-9)
    sl = np.s_[293:357, 293:357]
    s = strength[sl]
    l = line[sl]
    # donor bins spaced 5 native cells, using 15 and 30 km radii with ICON
    donor = np.s_[::5, ::5]
    good = strength[donor] >= 0.5
    pts = np.c_[X[donor][good], Y[donor][good]]
    hh = line[donor][good]
    pts2 = np.c_[X[sl].ravel(), Y[sl].ravel()]
    near = cKDTree(pts).query_ball_point(pts2, 30)
    reg = np.zeros((2, len(pts2)))
    for j, ids in enumerate(near):
        if len(ids) < 3:
            continue
        dist = np.linalg.norm(pts[ids] - pts2[j], axis=1)
        for radius, cap in [(15, 0.7), (30, 0.5)]:
            keep = dist <= radius
            if keep.sum() < 3:
                continue
            w = np.exp(-2 * (dist[keep] / radius) ** 2)
            h = hh[ids][keep]
            m = np.average(h, weights=w)
            var = np.average((h - m) ** 2, weights=w)
            if var <= 0.04:
                q = cap * min(1, w.sum() / 3) * np.clip(1 - var / 0.08, 0.5, 1)
                reg[:, j] = [m * q, q]
                break
    print(
        k,
        "local supported pixels",
        np.sum(s[27:38, 32:44] > 0.01),
        "min SWE",
        sd[sl][27:38, 32:44].min(),
        "regional",
        reg[1].max(),
    )
    np.save(f"lines{k}", np.stack([s * l, s, *reg.reshape(2, 64, 64), z[sl] * 0.001]))
