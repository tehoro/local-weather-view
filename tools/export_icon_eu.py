"""Build one complete ICON-EU run in a staging directory. No remote writes."""

import gzip
import json
import re

import numpy as np
from rasterio.features import shapes
from rasterio.transform import from_origin
from scipy.spatial import cKDTree

from icon_eu_source import LAYERS, WINDS, N, CLOUD_LEVELS
from temperature import encode_temperature
import wind_tiles

TILE = 2


def outline(lat, lon):
    """Nearest-cell mask on the sphere, retaining the curved grid edges."""

    def xyz(a, b):
        a, b = np.radians(a), np.radians(b)
        return 6371 * np.column_stack(
            [np.cos(a) * np.cos(b), np.cos(a) * np.sin(b), np.sin(a)]
        )

    tree = cKDTree(xyz(lat, lon))
    size = 0.05
    x = np.arange(-26, 65, size)
    y = np.arange(72, 24, -size)
    mask = np.zeros((len(y), len(x)), dtype="u1")
    for r in range(0, len(y), 40):
        a, b = np.meshgrid(y[r : r + 40], x, indexing="ij")
        d = tree.query(xyz(a.ravel(), b.ravel()), distance_upper_bound=5.9)[0]
        mask[r : r + 40] = np.isfinite(d).reshape(a.shape)
    transform = from_origin(x[0] - size / 2, y[0] + size / 2, size, size)
    ring = max(
        (g["coordinates"][0] for g, v in shapes(mask, transform=transform) if v),
        key=len,
    )
    return [[round(a, 4), round(b, 4)] for b, a in ring]


def partition(lat, lon):
    x = np.floor(lon / TILE).astype(int) * TILE
    y = np.floor(lat / TILE).astype(int) * TILE
    key = 1000 * y + x
    order = np.argsort(key, kind="stable")
    return {
        f"{x[ix[0]]}_{y[ix[0]]}": ix
        for ix in np.split(order, np.flatnonzero(np.diff(key[order])) + 1)
    }


def write_tiles(folder, tiles, *arrays):
    folder.mkdir(exist_ok=True)
    for name, ix in tiles.items():
        raw = b"".join(a[..., ix].tobytes() for a in arrays)
        (folder / (name + ".bin")).write_bytes(
            gzip.compress(raw, compresslevel=3, mtime=0)
        )


def cloud_fields(source, hour, previous, global_grid):
    """32 bytes/cell, in the order decoded by pages/cloud-diagnostics.js."""
    def read(field, level=None):
        return source.read(hour, field, level)

    def encode(x, scale=1000):
        return np.rint(25 * np.log1p(np.maximum(x, 0) * scale)).clip(0, 255).astype("u1")

    layers = [read(k) for k in ("CLCL", "CLCM", "CLCH")]
    layers.extend(read("CLC", k) for k in CLOUD_LEVELS)
    cover = np.rint(np.stack(layers)).clip(0, 100).astype("u1")
    heights = np.stack([np.rint(read(k) / 5).clip(-32768, 32767).astype("<i2")
                        for k in ("HBAS_CON", "HTOP_CON")])
    if global_grid:
        water = [encode(read(k + "_DIA") - read(k)) for k in ("TQC", "TQI")]
        water.append(encode(read("TQI_DIA")))
    else:
        water = [encode(read("TQC")), encode(read("TQI")), np.zeros_like(cover[0])]
    rain = read("RAIN_CON")
    water.append(encode(rain - previous))
    ice = np.stack([encode(read("QI", k), 1e7) for k in range(42, 9, -3)])
    return rain, (cover, heights, np.stack(water), ice)


def accum(source, hour, kind):
    return source.read(hour, kind + "_GSP") + source.read(hour, kind + "_CON")


def hourly(source, hour, zc, before):
    # As on the CH1 path, use a standard density profile for cloud extinction.
    cloud = np.empty(zc.shape, dtype="u1")
    temp = np.empty_like(cloud)
    for i, z in enumerate(zc):
        q = source.read(hour, "QC", i + 1) + 0.23 * source.read(hour, "QI", i + 1)
        density = 1260 * np.exp(-z / 8800)
        cloud[i] = np.rint(20 * np.log1p(1e4 * np.maximum(0, q) * density)).clip(0, 255)
        temp[i] = encode_temperature(source.read(hour, "T", i + 1))
    t = source.read(hour, "T_2M") - 273.15
    u, v = (source.read(hour, f + "_10M") for f in "UV")
    rain, snow = (accum(source, hour, f) for f in ("RAIN", "SNOW"))
    depth = source.read(hour, "H_SNOW") * 100
    swe = source.read(hour, "W_SNOW")
    # No native SNOWC. Ramp from bare to fully covered at 5 mm SWE.
    cover = np.clip(swe * 20, 0, 100)
    surface = np.array([t, u, v, depth, cover, swe, before[1], snow], dtype="<f2")
    series = np.array(
        [t, u, v, np.maximum(0, rain - before[0]), np.maximum(0, snow - before[1])],
        dtype="<f2",
    )
    if not np.isfinite(surface).all() or not np.isfinite(series).all():
        raise ValueError("Invalid surface series")
    return (surface, cloud, np.zeros_like(cloud), temp), series, (rain, snow)


def write_winds(folder, tiles, lat, lon, heights, winds):
    folder.mkdir(exist_ok=True)
    for name, ix in tiles.items():
        x, y = map(int, name.split("_"))
        code = np.floor((lon[ix] - x) * 10).astype(int) + 10 * TILE * np.floor(
            (lat[ix] - y) * 10
        ).astype(int)
        cell, bins, counts = np.unique(code, return_inverse=True, return_counts=True)
        # Average wind components in tenth-degree bins. Limit working set to one tile.
        out = np.zeros((len(cell), 4 + 6 * len(winds)), dtype="<f4")
        out[:, 0] = cell
        np.add.at(out[:, 1:4], bins, heights[:, ix].T)
        np.add.at(out[:, 4:], bins, winds[:, :, ix].reshape(-1, len(ix)).T)
        out[:, 1:] /= counts[:, None]
        (folder / (name + ".bin")).write_bytes(wind_tiles.encode(out))


def export(source, folder, scratch, hours, *, area=None):
    folder.mkdir(parents=True, exist_ok=True)
    scratch.mkdir(parents=True, exist_ok=True)
    steps = list(range(1, hours + 1))
    source.download(0)
    lat, lon, land = (source.read(0, k) for k in ("CLAT", "CLON", "FR_LAND"))
    tiles = partition(lat, lon)
    (folder / "area.json").write_text(
        json.dumps(area or outline(lat, lon), separators=(",", ":"))
    )
    zc = np.empty((LAYERS, len(lat)), dtype="f4")
    top = source.read(0, "HHL", 1)
    for i in range(LAYERS):
        base = source.read(0, "HHL", i + 2)
        if not (top > base).all():
            raise ValueError("Invalid layer heights")
        zc[i] = 0.5 * (top + base)
        top = base
    # Ground is signed. The renderer samples the atmosphere from MSL upwards.
    write_tiles(
        folder / "grid",
        tiles,
        lat,
        lon,
        np.rint(base).astype("<i2"),
        (land > 0.5).astype("u1"),
        np.maximum(0, np.rint(zc)).astype("<u2"),
    )
    series = np.memmap(
        scratch / "series", mode="w+", dtype="<f2", shape=(hours, 5, len(lat))
    )
    winds = np.memmap(
        scratch / "winds", mode="w+", dtype="<f4", shape=(hours, 6, len(lat))
    )
    before = (np.zeros_like(lat), np.zeros_like(lat))
    # Group 200 contains a complete timeline per tile. Keep grid-scale
    # instantaneous mass separate from the two hourly precipitation amounts.
    columns = np.memmap(scratch / "rain", mode="w+", dtype="<f2", shape=(hours, 3, len(lat)))
    previous_grid = 0
    previous = 0
    for i, hour in enumerate(steps):
        source.download(hour)
        frame, series[i], before = hourly(source, hour, zc, before)
        for j, l in enumerate(WINDS):
            for k, f in enumerate("UV"):
                winds[i, 2 * j + k] = source.read(hour, f, l)
        write_tiles(folder / str(hour), tiles, *frame)
        del frame
        grid = source.read(hour, "RAIN_GSP")
        columns[i, 0] = np.maximum(0, source.read(hour, "TQR"))
        columns[i, 1] = np.maximum(0, grid - previous_grid)
        columns[i, 2] = np.maximum(0, source.read(hour, "RAIN_CON") - previous)
        previous_grid = grid
        previous, diagnostics = cloud_fields(source, hour, previous, bool(area))
        write_tiles(folder / str(100 + hour), tiles, *diagnostics)
        del diagnostics
        print("Packed", source.cycle, hour, len(tiles), "tiles", flush=True)
    write_tiles(folder / "200", tiles, columns)
    write_tiles(folder / "series", tiles, series)
    write_winds(folder / "wind", tiles, lat, lon, zc[np.array(WINDS) - 1] / 1000, winds)
    manifest = dict(
        run=source.cycle,
        cloudDiagnostics=1,
        model="icon-nz" if area else "icon-eu",
        tileDegrees=TILE,
        spacingKm=13 if area else 6.5,
        levels=LAYERS,
        minutes=60,
        steps=steps,
        tiles=list(tiles),
        precipitationProfiles=False,
        rainColumns=1,
        snowCover="estimated from SWE",
        source="DWD ICON global, modified" if area else "DWD ICON-EU, modified",
        wind=wind_tiles.FORMAT,
    )
    (folder / "manifest.json").write_text(json.dumps(manifest, separators=(",", ":")))


def validate(site, run, steps, *, model="icon-eu", points=None):
    """Re-read every compressed tile before updating a local or remote index."""

    folder = site / run
    m = json.loads((folder / "manifest.json").read_text())
    tiles = m["tiles"]
    ring = json.loads((folder / "area.json").read_text())
    if (
        m["model"] != model
        or m["run"] != run
        or m["steps"] != steps
        or m["levels"] != LAYERS
        or m["tileDegrees"] != TILE
        or m["precipitationProfiles"] is not False
        or m.get("rainColumns") != 1
        or m["minutes"] != 60
        or len(set(tiles)) != len(tiles)
        or len(ring) < 4
        or ring[0] != ring[-1]
    ):
        raise ValueError("Invalid EU manifest or outline")
    count = 0
    for tile in tiles:
        if not re.fullmatch(r"-?\d+_-?\d+", tile) or any(
            int(x) % TILE for x in tile.split("_")
        ):
            raise ValueError("Invalid EU tile name")
        name = tile + ".bin"

        def read(key):
            return gzip.decompress((folder / str(key) / name).read_bytes())

        n, extra = divmod(len(read("grid")), 11 + 2 * LAYERS)
        count += n
        if extra or not n or len(read("series")) != 10 * n * len(steps):
            raise ValueError("Incomplete EU grid or series " + tile)
        rain = np.frombuffer(read(200), "<f2")
        if rain.size != 3 * len(steps) * n or not np.isfinite(rain).all() or (rain < 0).any():
            raise ValueError("Invalid rain columns " + tile)
        try:
            wind = wind_tiles.decode(
                (folder / "wind" / name).read_bytes(), len(steps), m.get("wind")
            )
        except ValueError:
            raise ValueError("Invalid EU wind profile " + tile)
        if (
            not np.isfinite(wind).all()
            or wind[:, 0].min() < 0
            or wind[:, 0].max() >= (TILE * 10) ** 2
            or len(set(wind[:, 0])) != len(wind)
        ):
            raise ValueError("Invalid EU wind profile " + tile)
        for k in steps:
            if m.get("cloudDiagnostics") and len(read(100 + k)) != 32 * n:
                raise ValueError(f"Incomplete cloud diagnostics {tile} T+{k}")
            if len(read(k)) != n * (16 + 3 * LAYERS):
                raise ValueError(f"Incomplete EU tile {tile} T+{k}")
    N_expected = N if points is None else points
    if count != N_expected:
        raise ValueError(f"Expected {N_expected} grid cells, got {count}")
