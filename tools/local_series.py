"""Read one point from cached surface files without triggering more downloads."""

import numpy as np
import eccodes as ec
from probe import messages


def cached_points(work):
    folder = work.parent
    with np.load(work / "grid.npz") as g:
        i = int(g["idx"][np.argmin(g["X"] ** 2 + g["Y"] ** 2)])

    def get(name, k):
        if not k:
            return 0.0
        path = folder / f"{name}{k:02}"
        if not path.is_file():
            return None
        for h in messages(path):
            if (
                ec.codes_get(h, "dataDate") != int(folder.name[:8])
                or ec.codes_get(h, "dataTime") != 100 * int(folder.name[8:])
                or ec.codes_get(h, "endStep") != k
            ):
                return None
            if name.endswith("_GSP") and ec.codes_get(h, "startStep") != 0:
                return None
            return ec.codes_get_double_element(h, "values", i)
        return None

    def rate(name, k):
        a, b = get(name, k - 1), get(name, k)
        return None if a is None or b is None else max(0, b - a)

    rows = []
    for k in range(1, 34):
        t, u, v = [get(name, k) for name in ("T_2M", "U_10M", "V_10M")]
        if None not in (t, u, v):
            rows.append(
                [k, [t - 273.15, u, v, rate("RAIN_GSP", k), rate("SNOW_GSP", k)]]
            )
    return rows
