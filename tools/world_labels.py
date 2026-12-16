"""Build viewer-only 5 degree GeoNames tiles. Run after tools/towns.py."""
import gzip
import socket
import json
from pathlib import Path
import urllib.request
import zipfile
from collections import defaultdict

socket.setdefaulttimeout(120)  # Bound every download.

cache = Path(".cache/peaks")
cache.mkdir(parents=True, exist_ok=True)
output = Path(".cache/world-labels")
output.mkdir(exist_ok=True)
tiles = defaultdict(list)
for source in ("allCountries", "cities1000"):
    path = cache / (source + ".zip")
    if not path.exists():
        urllib.request.urlretrieve("https://download.geonames.org/export/dump/" + path.name, path)
    with zipfile.ZipFile(path) as archive, archive.open(source + ".txt") as stream:
        for line in stream:
            peak = source == "allCountries"
            if peak and b"\tT\t" not in line:
                continue
            f = line.decode().split("\t")
            if peak and f[7] not in ("PK", "MT", "VLC"):
                continue
            if not peak and f[7] == "PPLX":
                continue
            y, x = map(float, f[4:6])
            score = int(f[15] or f[16]) if peak else int(f[14])
            tile = f"{min(35,int((90+y)//5))}_{int((180+x)//5)%72}"
            tiles[tile].append([f[1], y, x, int(peak), score])
for key, rows in tiles.items():
    raw = json.dumps(rows, ensure_ascii=False, separators=(",", ":")).encode()
    (output / (key + ".bin")).write_bytes(gzip.compress(raw, compresslevel=6, mtime=0))
(output / "index.json").write_text(json.dumps(sorted(tiles)))
print(len(tiles), sum(map(len,tiles.values())))
