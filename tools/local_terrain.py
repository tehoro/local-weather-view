"""Construct a regional Copernicus DEM and an optional Swiss 2 m inset."""

import math, gzip, json
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
import requests
import numpy as np
from rasterio.merge import merge
from scipy.ndimage import map_coordinates, distance_transform_edt
from pyproj import Transformer
from fetch_scene import root, download


def coordinates(lat, lon, bearing):
    a, b = np.sin(np.radians(bearing)), np.cos(np.radians(bearing))

    def ll(x, y):
        return lon + (a * x - b * y) / (111.32 * np.cos(np.radians(lat))), lat + (
            b * x + a * y
        ) / 111.16

    return ll


def global_dem(index):
    lat, lon = index
    tile = f"Copernicus_DSM_COG_10_N{lat:02}_00_{'E' if lon >= 0 else 'W'}{abs(lon):03}_00_DEM"
    path = f"dem/{tile}.tif"
    url = f"https://copernicus-dem-30m.s3.amazonaws.com/{tile}/{tile}.tif"
    if not (root / path).exists():
        # The bucket omits tiles entirely over water. Only an empty listing counts.
        r = requests.get(
            "https://copernicus-dem-30m.s3.amazonaws.com/",
            params={"list-type": "2", "prefix": tile + "/", "max-keys": 1},
            timeout=25,
        )
        r.raise_for_status()
        if "<KeyCount>0</KeyCount>" in r.text:
            return None
        download((path, lambda: url))
    return root / path


def swiss_tiles(ll):
    y, x = np.mgrid[-2.05:2.06:0.02, -1.01:7.21:0.02]
    l, t = ll(x, y)
    if l.max() < 5.85 or l.min() > 10.55 or t.min() > 47.86 or t.max() < 45.8:
        return []
    proj = Transformer.from_crs(4326, 2056, always_xy=True)
    e, n = proj.transform(l, t)
    wanted = {
        f"{i}-{j}"
        for i, j in zip((e // 1000).astype(int).flat, (n // 1000).astype(int).flat)
    }
    bbox = f"{l.min() - 0.001},{t.min() - 0.001},{l.max() + 0.001},{t.max() + 0.001}"
    url = (
        "https://data.geo.admin.ch/api/stac/v1/collections/ch.swisstopo.swissalti3d/items?bbox="
        + bbox
        + "&limit=1000"
    )
    tiles = {}
    while url:
        r = requests.get(url, timeout=30)
        r.raise_for_status()
        page = r.json()
        for item in page["features"]:
            for name, v in item["assets"].items():
                if name.endswith("_2_2056_5728.tif") and Path(name).name == name:
                    cell = name.split("_")[2]
                    if cell in wanted and (cell not in tiles or name > tiles[cell][0]):
                        tiles[cell] = (name, v["href"])
        url = next((v["href"] for v in page["links"] if v["rel"] == "next"), None)
    with ThreadPoolExecutor(5) as pool:
        list(
            pool.map(
                download, [(f"dem/{name}", lambda u=u: u) for name, u in tiles.values()]
            )
        )
    return [root / "dem" / name for name, _ in tiles.values()]


def save(path, z):
    delta = np.diff(
        np.rint(z).astype("<i2"), axis=1, prepend=np.zeros((len(z), 1), dtype="<i2")
    )
    path.write_bytes(gzip.compress(delta.tobytes(), compresslevel=4, mtime=0))


def make(lat, lon, bearing, out, fine=True, report=print):
    out.mkdir(parents=True, exist_ok=True)
    if (out / "terrain.json").exists():
        return
    ll = coordinates(lat, lon, bearing)
    xs, ys = ll(np.array([-19, -19, 19, 19]), np.array([-19, 19, -19, 19]))
    jobs = [
        (y, x)
        for y in range(math.floor(ys.min()), math.floor(ys.max()) + 1)
        for x in range(math.floor(xs.min()), math.floor(xs.max()) + 1)
    ]
    report("Loading Copernicus terrain")
    with ThreadPoolExecutor(4) as pool:
        paths = [p for p in pool.map(global_dem, jobs) if p]

    def resample(paths, shape, origin, spacing, proj=None):
        dem, m = merge(paths, dtype="float32", nodata=-9999)
        z = np.empty(shape, dtype="f4")
        for i in range(0, shape[0], 128):
            y, x = np.indices((128, shape[1]))
            l, t = ll((x - origin[0]) * spacing, (y + i - origin[1]) * spacing)
            px, py = (~m) * (proj.transform(l, t) if proj else (l, t))
            z[i : i + 128] = map_coordinates(
                dem[0], (py - 0.5, px - 0.5), order=1, cval=-9999
            )
        return z

    coarse = (
        resample(paths, (2048, 2048), (1024, 1024), 0.018)
        if paths
        else np.zeros((2048, 2048), dtype="f4")
    )
    coarse = np.clip(coarse, 0, 5200)
    save(out / "alps.gz", coarse)
    paths = []
    label = "Copernicus GLO-30"
    if fine:
        report("Checking swissALTI3D coverage and loading 2 m tiles")
        try:
            paths = swiss_tiles(ll)
        except (requests.RequestException, RuntimeError):
            label += " · Swiss service unavailable"
    if paths:
        patch = resample(
            paths,
            (2048, 4096),
            (500, 1024),
            0.002,
            Transformer.from_crs(4326, 2056, always_xy=True),
        )
        valid = (patch >= 0) & (patch < 5000)
        if not valid.any():
            paths = []
    if paths:
        if not valid.all():
            # Blend to the regional surface across gaps and national borders.
            weight = np.minimum(1, distance_transform_edt(valid) / 50)
            for i in range(0, 2048, 128):
                y, x = np.indices((128, 4096))
                region = map_coordinates(
                    coarse, ((y + i - 1024) / 9 + 1024, (x - 500) / 9 + 1024), order=1
                )
                sl = slice(i, i + 128)
                patch[sl] = np.where(valid[sl], patch[sl], 0) * weight[sl] + region * (
                    1 - weight[sl]
                )
        base = round(float(patch[1024, 500]))
        config = dict(width=4096, height=2048, dx=0.002, x=500, y=1024)
        label = "swissALTI3D 2 m + Copernicus GLO-30"
    else:
        base = round(float(coarse[1024, 1024]))
        patch = coarse[512:1536, 512:1536]
        config = dict(width=1024, height=1024, dx=0.018, x=512, y=512)
    save(out / "peak.gz", patch - base)
    (out / "terrain.json").write_text(
        json.dumps(dict(base=base, patch=config, terrain=label))
    )


def skyline(folder, base):
    """Aim a little below the forward terrain horizon."""
    encoded = gzip.decompress((folder / "alps.gz").read_bytes())
    line = np.frombuffer(encoded, dtype="<i2").reshape(2048, 2048)[1024].cumsum()
    angles = np.degrees(np.arctan2(line[1029:1994] - base - 4, np.arange(5, 970) * 18))
    return round(float(np.clip(angles.max() - 5, 3, 48)), 2)
