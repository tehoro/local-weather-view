"""Build viewer place labels from GeoNames cities1000 (CC BY)."""
import json
import socket
from pathlib import Path
import urllib.request
import zipfile

socket.setdefaulttimeout(120)  # Bound every download.

path = Path(".cache/peaks/cities1000.zip")
path.parent.mkdir(parents=True, exist_ok=True)
if not path.exists():
    urllib.request.urlretrieve("https://download.geonames.org/export/dump/" + path.name, path)
rows = []
with zipfile.ZipFile(path) as archive, archive.open("cities1000.txt") as stream:
    for line in stream:
        f = line.decode().split("\t")
        lat, lon = map(float, f[4:6])
        pop = int(f[14])
        regional = f[8] == "NZ" or (42 <= lat <= 51 and -1 <= lon <= 18)
        if f[7] == "PPLX" or (not regional and pop < 15000 and f[7] != "PPLC"):
            continue
        rows.append((pop, [f[1], lat, lon]))
rows.sort(reverse=True)
Path("selector/towns.json").write_text(json.dumps(
    [r for _, r in rows], ensure_ascii=False, separators=(",", ":")
).replace("],[", "],\n[") + "\n")
