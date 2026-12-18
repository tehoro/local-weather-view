"""Snapshot fixed model boundaries for the selector when grid definitions change."""

import gzip
import json
from pathlib import Path

import numpy as np
import requests

root = "https://lwv-fields.neilgordon.workers.dev/"
selector = Path(__file__).resolve().parents[1] / "selector"


def get(path):
    response = requests.get(root + path, timeout=40)
    response.raise_for_status()
    return response


def wrf(base):
    m = get(base + "manifest.json").json()
    nx, ny = m["nx"], m["ny"]
    grid = np.frombuffer(gzip.decompress(get(base + "grid.bin").content), "<f4")
    lat, lon = grid[: 2 * nx * ny].reshape(2, ny, nx)
    lon = lon % 360

    def edge(a):
        return np.concatenate([a[0, :-1], a[:-1, -1], a[-1, :0:-1], a[:0:-1, 0]])

    return [
        [round(float(y), 5), round(float(x), 5)] for y, x in zip(edge(lat), edge(lon))
    ]


if __name__ == "__main__":
    nz = get("nz/latest.json").json()
    base = f"nz/{nz['run']}/m20/h{nz['hours']}/"
    eu = get("eu/latest.json").json()["run"]
    iconau = get("iconau/latest.json").json()["run"]
    iconz = get("iconz/latest.json").json()["run"]
    # The HRRR grid is fixed. Trace the centres of its outermost cells.
    import pyproj
    proj = pyproj.Proj(proj="lcc", R=6371229, lat_1=38.5, lat_2=38.5, lon_0=-97.5, lat_0=38.5)
    x, y = proj(237.280472, 21.138123)
    i, j = np.linspace(0,1798,160), np.linspace(0,1058,160)
    lon, lat = proj(x+3000*np.r_[i,j*0+1798,i[::-1],j*0],
                    y+3000*np.r_[i*0,j,i*0+1058,j[::-1]], inverse=True)
    areas = {
        "hrrr": np.round(np.stack([lat,lon],axis=1),5).tolist(),
        "iconau": get(f"iconau/{iconau}/area.json").json(),
        "iconz": get(f"iconz/{iconz}/area.json").json(),
        "eu": get(f"eu/{eu}/area.json").json(),
        "ch": json.loads((selector / "area.json").read_text()),
        "nz": wrf(base + "5/"),
        "cook": wrf(base + "1/"),
    }
    for key, points in areas.items():
        print(key, len(points), [(min(a), max(a)) for a in zip(*points)])
    (selector / "coverage.json").write_text(
        json.dumps(areas, separators=(",", ":")) + "\n"
    )
