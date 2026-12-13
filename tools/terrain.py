"""Resample public DEMs in the camera's local coordinate system."""

from pathlib import Path
import gzip
import numpy as np
from rasterio.merge import merge
from scipy.ndimage import map_coordinates
from scene_geo import swiss, ll, distance


def make(directory, out):
    def sample(paths, shape, offset, res, transform):
        dem, m = merge(paths, dtype="float32", nodata=-9999)
        result = np.empty(shape, dtype="f4")
        for i in range(0, shape[0], 128):
            y, x = np.indices((128, shape[1]))
            u, v = transform((x - offset[0]) * res, (y + i - offset[1]) * res)
            px, py = (~m) * (u, v)
            result[i : i + 128] = map_coordinates(
                dem[0], (py - 0.5, px - 0.5), order=1, cval=-9999
            )
        if not (result.min() > 0 and result.max() < 5000):
            raise ValueError("Incomplete DEM coverage")
        return result

    def save(name, z):
        delta = np.diff(
            np.rint(z).astype("<i2"), axis=1, prepend=np.zeros((len(z), 1), dtype="<i2")
        )
        (out / (name + ".gz")).write_bytes(
            gzip.compress(delta.tobytes(), compresslevel=5, mtime=0)
        )

    coarse = sample(
        [directory / f"{i}.tif" for i in (7, 8)],
        (2048, 2048),
        (1024, 1024),
        0.018,
        lambda x, y: ll(x, y)[::-1],
    )
    save("alps", coarse)
    fine = sample(
        sorted(directory.glob("swiss*_2_2056_5728.tif")),
        (2048, 4096),
        (500, 1024),
        0.002,
        swiss,
    )
    base = round(float(fine[1024, 500]))
    print(
        "Camera ground and summit (m)", base, fine[1024, 500 + round(distance / 0.002)]
    )
    save("peak", fine - base)
    (out / "base.txt").write_text(str(base))


if __name__ == "__main__":
    out = Path(".cache/terrain")
    out.mkdir(exist_ok=True)
    make(Path(".cache/dem"), out)
