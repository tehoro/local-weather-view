import numpy as np

lat, lon = 46.0195, 7.7484
dx = (7.6586 - lon) * 77.45
dy = (45.9763 - lat) * 111.16
r = np.hypot(dx, dy)
a = dx / r
b = dy / r


def ll(x, y):
    return lat + (b * x + a * y) / 111.16, lon + (a * x - b * y) / 77.45
