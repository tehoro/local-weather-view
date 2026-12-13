import os, json
import numpy as np
from pyproj import Transformer

point = json.loads(os.environ.get("LWV_LOCATION", "null"))
lat, lon = (point["lat"], point["lon"]) if point else (46.624, 8.041)
scale = 111.32 * np.cos(np.radians(lat))
dx, dy = (8.0056 - lon) * scale, (46.5775 - lat) * 111.16
distance = np.hypot(dx, dy)
if point:
    distance = 8.45
    a, b = np.sin(np.radians(point["bearing"])), np.cos(np.radians(point["bearing"]))
else:
    a, b = dx / distance, dy / distance


def ll(x, y):
    return lat + (b * x + a * y) / 111.16, lon + (a * x - b * y) / scale


proj = Transformer.from_crs(4326, 2056, always_xy=True)


def swiss(x, y):
    lt, ln = ll(x, y)
    return proj.transform(ln, lt)
