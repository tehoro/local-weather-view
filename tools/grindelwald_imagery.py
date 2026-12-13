"""Package original SWISSIMAGE JPEG tiles for the Grindelwald terrain trial.
Source ©swisstopo. See https://www.swisstopo.admin.ch/en/terms-of-use-free-geodata-and-geoservices
"""

import concurrent.futures
import math
from pathlib import Path
import struct
import time
import requests

cache = Path(".cache/swissimage")
out = Path("dist/site/grindelwald")
lat, lon = 46.624, 8.041
levels = (13, 15, 16)


def tile(key):
    z, x, y = key
    path = cache / f"{z}_{x}_{y}.jpeg"
    if path.exists():
        return path.read_bytes()
    url = f"https://wmts.geo.admin.ch/1.0.0/ch.swisstopo.swissimage/default/current/3857/{z}/{x}/{y}.jpeg"
    for attempt in range(3):
        try:
            r = requests.get(url, timeout=30)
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
    west = round((0.5 + lon / 360) * n) - 4
    north = (
        round((0.5 - math.asinh(math.tan(math.radians(lat))) / (2 * math.pi)) * n) - 4
    )
    keys = [(z, x, y) for y in range(north, north + 8) for x in range(west, west + 8)]
    with concurrent.futures.ThreadPoolExecutor(4) as pool:
        data = list(pool.map(tile, keys))
    raw = struct.pack("<67I", z, west, north, *map(len, data)) + b"".join(data)
    (out / f"swissimage-{z}.bin").write_bytes(raw)
    print(z, west, north, len(raw), flush=True)


if __name__ == "__main__":
    cache.mkdir(parents=True, exist_ok=True)
    out.mkdir(parents=True, exist_ok=True)
    for z in levels:
        export(z)
    (out / "README.txt").write_text(
        "SWISSIMAGE aerial photography ©swisstopo. The imagery in swissimage-*.bin "
        "is subject to the source terms.\n"
        "https://www.swisstopo.admin.ch/en/terms-of-use-free-geodata-and-geoservices\n",
        encoding="utf-8",
    )
