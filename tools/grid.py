from geo import a, b, lat, lon, scale
import numpy as np
import eccodes as e, glob

with open(glob.glob("../horizontal*")[0], "rb") as f:
    while h := e.codes_grib_new_from_file(f):
        k = e.codes_get(h, "shortName")
        if k == "tlat":
            lt = e.codes_get_values(h)
        if k == "tlon":
            ln = e.codes_get_values(h)
        e.codes_release(h)
x = (ln - lon) * scale
y = (lt - lat) * 111.16
X = x * a + y * b
Y = -x * b + y * a
idx = np.where((abs(X) < 36) & (abs(Y) < 36))[0]
print(len(idx), idx.min(), idx.max(), len(np.where(np.diff(idx) > 1000)[0]))
np.savez("grid", idx=idx, X=X[idx], Y=Y[idx])
