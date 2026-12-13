import numpy as np

lat, lon = 46.0195, 7.7484
dx = (7.6586 - lon) * 77.45
dy = (45.9763 - lat) * 111.16
r = np.hypot(dx, dy)
a = dx / r
b = dy / r


def ll(x, y):
    return lat + (b * x + a * y) / 111.16, lon + (a * x - b * y) / scale


# The archive keeps its original geometry and step numbering.
import os

scale = 77.45
steps = range(7, 18)
cycle = "2026121300"
if os.getenv("LWV_SCENE") in ("grindelwald", "selector"):
    from scene_geo import lat, lon, a, b, scale as scale

    steps = list(map(int, os.environ["LWV_STEPS"].split(",")))
    cycle = os.environ["LWV_RUN"]
