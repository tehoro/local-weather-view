"""Read-only skyline audit. Run with uv run tools/audit_boulder.py after buildings.py."""
# /// script
# dependencies = ["numpy", "pillow", "pyarrow", "shapely>=2"]
# ///
from pathlib import Path
from functools import lru_cache
import json
import math
import urllib.request

import numpy as np
import pyarrow.parquet as pq
import shapely
from PIL import Image

cache = Path(".cache/cities")


@lru_cache(None)
def terrain(x, y):
    # Mapzen Terrarium, zoom 14 (~7 m pixels at Boulder).
    path = cache / f"dem14-{x}-{y}.png"
    if not path.exists():
        url = f"https://s3.amazonaws.com/elevation-tiles-prod/terrarium/14/{x}/{y}.png"
        with urllib.request.urlopen(url, timeout=20) as r:
            path.write_bytes(r.read())
    rgb = np.asarray(Image.open(path).convert("RGB"), dtype=float)
    return rgb @ [256, 1, 1/256] - 32768


def elevation(lon, lat):
    x = int((lon + 180) / 360 * 2**22)
    y = int((1 - math.asinh(math.tan(math.radians(lat))) / math.pi) * 2**21)
    return terrain(x//256, y//256)[y%256, x%256]


def audit():
    data = pq.read_table(cache / "boulder-colors.parquet")
    shapes = shapely.from_wkb(data["geometry"].to_numpy())
    centres = shapely.get_coordinates(shapely.centroid(shapes))
    scale = [111320 * math.cos(math.radians(40.015)), 111160]
    heights = data["height"].to_numpy()
    floors = data["num_floors"].to_numpy()
    heights = np.where((heights >= 1) & (heights <= 650), heights,
                       np.where((floors >= 1) & (floors <= 100), floors * 3.2 + .6, 0))
    features = []
    for i in np.flatnonzero(np.rint(heights * 10) >= 220):
        c = centres[i]
        neighbours = int(np.sum(np.linalg.norm((centres-c)*scale, axis=1) < 500)) - 1
        points = shapely.get_coordinates(shapely.segmentize(shapes[i], .00008))
        relief = np.ptp([elevation(*p) for p in points])
        # Estimate local slope over 60 m, independently of the footprint width.
        gradient = [(elevation(*(c+d))-elevation(*(c-d)))/60 for d in np.eye(2)*30/scale]
        slope = math.degrees(math.atan(math.hypot(*gradient)))
        sparse = neighbours < 50
        unknown = not data["class"][int(i)].as_py() and not np.isfinite(floors[i])
        review = sparse and (slope >= 15 or relief >= 10 or unknown)
        props = dict(review=bool(review), height_m=round(float(heights[i]), 1),
                     slope_deg=round(slope, 1), relief_m=round(float(relief), 1),
                     neighbours_500m=neighbours, unclassified_no_floors=bool(unknown))
        features.append(dict(type="Feature", geometry=json.loads(shapely.to_geojson(shapes[i])), properties=props))
        if review:
            print(c, props)
    print(len(shapes), "footprints,", len(features), "skyline candidates")
    (cache / "boulder-audit.geojson").write_text(json.dumps(dict(type="FeatureCollection", features=features)))


if __name__ == "__main__":
    audit()
