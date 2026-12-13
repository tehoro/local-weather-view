"""Build the selector outline from the actual ICON grid centres."""

import json, sys
import numpy as np
from pathlib import Path
import eccodes as ec
from probe import messages
from scipy.spatial import cKDTree
from rasterio.features import shapes
from rasterio.transform import from_origin


def grid(path):
    cells = {}
    for h in messages(path):
        k = ec.codes_get(h, "shortName")
        if k in ("tlon", "tlat"):
            cells[k] = ec.codes_get_values(h)
    return cKDTree(np.c_[cells["tlon"] * 77, cells["tlat"] * 111])


if __name__ == "__main__":
    tree = grid(Path(sys.argv[1]))
    y, x = np.mgrid[51:41:-0.025, -1:18:0.025]
    mask = (
        tree.query(np.c_[x.ravel() * 77, y.ravel() * 111])[0].reshape(x.shape) < 0.95
    ).astype("uint8")
    polygons = [
        g["coordinates"][0]
        for g, v in shapes(mask, transform=from_origin(-1.0125, 51.0125, 0.025, 0.025))
        if v
    ]
    coords = max(polygons, key=len)
    Path("selector/area.json").write_text(
        json.dumps(
            [[round(y, 4), round(x, 4)] for x, y in coords], separators=(",", ":")
        )
    )
