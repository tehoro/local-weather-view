"""Simplify LINZ Topo50 lake outlines (CC BY 4.0) for the NZ viewer.
Run from the project root with Shapely 2 installed.
Source https://data.linz.govt.nz/layer/50293-nz-lake-polygons-topo-150k/
"""
import gzip
import socket
import json
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import urlretrieve

from shapely.geometry import shape, box

socket.setdefaulttimeout(120)  # Bound every download.

url = ("https://services.arcgis.com/xdsHIIxuCWByZiCB/arcgis/rest/services/"
       "NZ_Lake_Polygons_Topo_1_50k/FeatureServer/0/query")
source = Path(".cache/lakes.geojson")
if not source.exists():
    source.parent.mkdir(exist_ok=True)
    urlretrieve(url + "?" + urlencode(dict(
        where="Shape__Area>=50000", returnGeometry="true", outSR=4326,
        outFields="OBJECTID,name,perennial", geometryPrecision=5, f="geojson"
    )), source)
data = json.loads(source.read_text())
if data.get("properties", {}).get("exceededTransferLimit") or len(data["features"]) >= 2000:
    raise ValueError("Fetch lake polygons in pages")
lakes = []
for feature in data["features"]:
    geom = shape(feature["geometry"]).simplify(.00004, preserve_topology=True)
    for poly in ([geom] if geom.geom_type == "Polygon" else geom.geoms):
        if not poly.intersects(box(164, -49, 180, -33)):
            continue
        rings = [[round(n * 100000) for point in ring.coords[:-1] for n in point]
                 for ring in [poly.exterior, *poly.interiors]]
        lakes.append([poly.bounds, rings])
raw = json.dumps(lakes, separators=(",", ":")).encode()
Path("selector/nz-lakes.bin").write_bytes(gzip.compress(raw, mtime=0))
print(len(lakes), "lake polygons")
