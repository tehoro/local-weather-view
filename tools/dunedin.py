"""Prepare a small central Dunedin web tile pyramid from LINZ public COG overviews.
Requires numpy, rasterio, pyproj, requests and Pillow with WebP support.
"""

from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path
import json
import math
import sys
import time
import numpy as np
from PIL import Image
from pyproj import Transformer
import rasterio
from rasterio.warp import reproject, Resampling
from rasterio.transform import from_origin
import requests

URL = "https://nz-imagery.s3.ap-southeast-2.amazonaws.com/otago/otago_2023-2024_0.1m/rgb/2193/"
LAT, LON = -45.87416, 170.50362
GRID = Transformer.from_crs(3857, 2193, always_xy=True)
R = math.pi * 6378137
CACHE = Path(".cache/dunedin")
CACHE.mkdir(exist_ok=True, parents=True)


def overview(name, res):
    target = CACHE / f"{name}-{res}.npy"
    if not target.is_file():
        for retry in range(3):
            try:
                with rasterio.Env(
                    GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR",
                    GDAL_HTTP_TIMEOUT="30",
                    CPL_VSIL_CURL_ALLOWED_EXTENSIONS=".tiff",
                ):
                    with rasterio.open(URL + name + ".tiff") as img:
                        assert img.shape == (7200, 4800) and img.count == 4
                        pixels = img.read(
                            out_shape=(4, 7200 // res, 4800 // res),
                            resampling=Resampling.average,
                        )
                np.save(target, pixels)
                break
            except rasterio.errors.RasterioError:
                if retry == 2:
                    raise
                time.sleep(2)
    return np.load(target)


def build(root, z, radius, decimation, items):
    # One output file spans 2 x 2 conventional 256-pixel Web Mercator tiles.
    n = 2**z
    x0 = 2 * (round((0.5 + LON / 360) * n / 2) - radius)
    y0 = 2 * (
        round((0.5 - math.asinh(math.tan(math.radians(LAT))) / (2 * math.pi)) * n / 2)
        - radius
    )
    px = 2 * R / (256 * n)
    west, north = x0 * 256 * px - R, R - y0 * 256 * px
    size = 1024 * radius
    x, y = GRID.transform(
        [west, west, west + size * px, west + size * px], [north, north - size * px] * 2
    )
    # LINZ NZTM 1:1000 sheets within CE17.
    col = int((min(x) - 1396000) // 480)
    row = int((4938000 - max(y)) // 720)
    cols = 1 + int((max(x) - 1396000) // 480) - col
    rows = 1 + int((4938000 - min(y)) // 720) - row
    assert col >= 0 and col + cols <= 50 and row >= 0 and row + rows <= 50
    w, h = 4800 // decimation, 7200 // decimation
    mosaic = np.zeros((4, rows * h, cols * w), dtype="uint8")
    with ThreadPoolExecutor(6) as pool:
        jobs = {}
        for j in range(rows):
            for i in range(cols):
                name = f"CE17_1000_{row+j+1:02}{col+i+1:02}"
                if name in items:
                    jobs[pool.submit(overview, name, decimation)] = (i, j)
        print(z, len(jobs), "source sheets", flush=True)
        for k, future in enumerate(as_completed(jobs)):
            i, j = jobs[future]
            mosaic[:, j * h : (j + 1) * h, i * w : (i + 1) * w] = future.result()
            if k % 50 == 0:
                print(z, k, flush=True)
    out = np.zeros((4, size, size), dtype="uint8")
    reproject(
        mosaic,
        out,
        src_transform=from_origin(
            1396000 + 480 * col, 4938000 - 720 * row, 0.1 * decimation, 0.1 * decimation
        ),
        src_crs="EPSG:2193",
        dst_transform=from_origin(west, north, px, px),
        dst_crs="EPSG:3857",
        src_alpha=4,
        dst_alpha=4,
        resampling=Resampling.bilinear,
        num_threads=4,
    )
    folder = root / str(z)
    folder.mkdir(exist_ok=True, parents=True)
    tiles = []
    for j in range(2 * radius):
        for i in range(2 * radius):
            block = out[:, j * 512 : (j + 1) * 512, i * 512 : (i + 1) * 512]
            if not block[3].any():
                continue
            name = f"{x0+i*2}-{y0+j*2}"
            tiles.append(name)
            Image.fromarray(block.transpose(1, 2, 0)).save(
                folder / (name + ".webp"), quality=85, method=3
            )
    return tiles


if __name__ == "__main__":
    root = Path(sys.argv[1])
    response = requests.get(URL + "collection.json", timeout=30)
    response.raise_for_status()
    items = {
        Path(o["href"]).stem for o in response.json()["links"] if o["rel"] == "item"
    }
    tiles = {
        z: build(root, z, r, d, items)
        for z, r, d in [(18, 9, 4), (16, 5, 16), (14, 2, 16)]
    }
    (root / "tiles.json").write_text(json.dumps(tiles))
