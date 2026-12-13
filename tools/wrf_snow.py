"""Local WRF snow input check for the future New Zealand adapter.

Read one wrfout file. Return the six ground channels used by ray.wgsl on
the native grid, before projection into a particular camera's 64 km square.
This check never writes model data or contacts a remote service.
"""

import sys

import netCDF4 as nc
import numpy as np
from scipy.ndimage import uniform_filter


def ground(dataset):
    def field(name):
        return np.asarray(dataset[name][0], dtype=float)

    land = field("LANDMASK") > 0.5
    height = np.maximum(0, field("HGT")) / 1000
    swe = field("SNOW")  # kg/m², numerically equal to mm water
    cover = np.where(land, np.clip(field("SNOWC"), 0, 1), 0)
    dx = float(dataset.DX) / 1000
    # Preserve the Swiss 9 x 9 window at 1 km. At 5 km require independent
    # snowy and bare neighbours within a smaller 5 x 5 native stencil.
    width = 9 if dx <= 1.5 else 5

    def total(values):
        return np.rint(
            uniform_filter(values.astype(float), width, mode="constant") * width**2
        )

    def elevation(mask):
        count = total(mask)
        z = uniform_filter(height * mask, width, mode="constant") * width**2
        return count, z / np.maximum(1, count)

    ns, snowy = elevation(land & (swe >= 5))
    nd, bare = elevation(land & (swe <= 0.5))
    observed = (ns >= 7) & (nd >= 7) & (snowy - bare > 0.3) & land
    line = np.where(observed, (snowy + bare) / 2, 0)
    # Smooth the transition and weight it by support as in pages/weather.js.
    n = total(observed)
    confidence = np.minimum(1, n / (40 if width == 9 else 13)) * land
    regional = (
        uniform_filter(line, width, mode="constant") * width**2 / np.maximum(1, n)
    )
    return np.stack(
        [
            cover,
            confidence * regional,
            confidence,
            np.zeros_like(cover),
            np.zeros_like(cover),
            height,
        ]
    )


if __name__ == "__main__":
    for path in sys.argv[1:]:
        with nc.Dataset(path) as dataset:
            planes = ground(dataset)
            assert np.isfinite(planes).all()
            assert not np.any(planes[0][dataset["LANDMASK"][0] == 0])
            print(
                dataset.DX,
                "m",
                int(planes[0].sum()),
                "snow-covered cell equivalents,",
                int(np.count_nonzero(planes[2])),
                "cells with local snowline support",
            )
