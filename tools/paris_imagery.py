"""Cache IGN orthophotos for Paris. See https://www.data.gouv.fr/datasets/bd-ortho-r"""

import concurrent.futures
import math
from pathlib import Path
import struct
import time
import requests

cache = Path(".cache/ign")
out = Path("dist/site/paris")
lat, lon = 48.86255, 2.288
levels = (13, 15, 16)


def tile(key):
    z, x, y = key
    path = cache / f"{z}_{x}_{y}.jpeg"
    if path.exists():
        return path.read_bytes()
    url = f"https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=ORTHOIMAGERY.ORTHOPHOTOS&STYLE=normal&FORMAT=image/jpeg&TILEMATRIXSET=PM&TILEMATRIX={z}&TILECOL={x}&TILEROW={y}"
    for attempt in range(3):
        try:
            r = requests.get(url + ("&EXCEPTIONS=XML" if attempt else ""), timeout=10)
            r.raise_for_status()
            if r.content.startswith(b"\xff\xd8") and r.content.endswith(b"\xff\xd9"):
                path.write_bytes(r.content)
                return r.content
        except requests.RequestException:
            pass
        time.sleep(2**attempt)
    raise ValueError(url)


def export(z):
    n = 2**z
    west = round((0.5 + lon / 360) * n) - 3
    north = (
        round((0.5 - math.asinh(math.tan(math.radians(lat))) / (2 * math.pi)) * n) - 3
    )
    keys = [(z, x, y) for y in range(north, north + 6) for x in range(west, west + 6)]
    with concurrent.futures.ThreadPoolExecutor(4) as pool:
        data = list(pool.map(tile, keys))
    raw = struct.pack("<39I", z, west, north, *map(len, data)) + b"".join(data)
    (out / f"ign-{z}.bin").write_bytes(raw)
    print(z, west, north, len(raw), flush=True)


if __name__ == "__main__":
    cache.mkdir(parents=True, exist_ok=True)
    out.mkdir(parents=True, exist_ok=True)
    for z in levels:
        export(z)
    (out / "README.txt").write_text(
        "Orthophotos © IGN France, retrieved 13 December 2026. Licence Ouverte 2.0. https://www.data.gouv.fr/datasets/bd-ortho-r"
    )
