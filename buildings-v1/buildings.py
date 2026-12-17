"""Build the public trial's ODbL footprint tiles. Run with uv run tools/buildings.py."""

# /// script
# requires-python = ">=3.11"
# dependencies = ["pyarrow", "shapely>=2.1", "numpy", "mapbox-earcut"]
# ///
import gzip, math, struct, json, urllib.request
import socket
from pathlib import Path
from collections import defaultdict, Counter

import mapbox_earcut
import numpy as np
import pyarrow as pa
import pyarrow.dataset as ds
import pyarrow.fs as fs
import pyarrow.parquet as pq
import shapely

socket.setdefaulttimeout(120)  # Bound every download.

release = "2026-11-18.0"
cities = [
    ("sf", 37.775, -122.429, 10),
    ("la", 34.072, -118.306, 12),
    ("nyc", 40.724, -73.97, 12),
    ("wellington", -41.298, 174.78, 6),
    ("auckland", -36.864, 174.766, 8),
    ("geneva", 46.203, 6.145, 6),
    ("london", 51.51, -0.105, 9),
    ("cairo", 30.02, 31.195, 9),
    ("rome", 41.895, 12.49, 8),
    ("singapore", 1.335, 103.84, 15),
    ("boulder", 40.015, -105.2705, 8),
    ("denver", 39.744, -104.994, 12),
]
# Interior points of footprints replaced by custom models or excluded as
# artefacts. Test the actual polygons to preserve nearby buildings.
landmark_points = {
    "sf": [(-122.402786, 37.795166), (-122.453063, 37.755242)],  # Pyramid and Sutro Tower
    "boulder": [
        (-105.274359, 39.978277), (-105.274866, 39.977890),  # NCAR Mesa Lab
        (-105.293156, 39.987303),  # Spurious 29.7 m block on the Flatirons ridge
    ],
    "denver": [(-104.996559, 39.742484)],  # Colorado Convention Center
}
cache = Path(".cache/cities")
cache.mkdir(parents=True, exist_ok=True)
out = cache / "buildings-v1"
out.mkdir(exist_ok=True)


def extract(name, lat, lon, radius):
    path = cache / (name + "-colors.parquet")
    if not path.exists():
        index = cache / "index.parquet"
        if not index.exists():
            urllib.request.urlretrieve(
                f"https://stac.overturemaps.org/{release}/collections.parquet", index
            )
        dx, dy = radius / (111.32 * math.cos(math.radians(lat))), radius / 111.16
        files = []
        for row in pq.read_table(index).to_pylist():
            box = row["bbox"]
            if (
                row["collection"] == "building"
                and box["xmin"] <= lon + dx
                and box["xmax"] >= lon - dx
                and box["ymin"] <= lat + dy
                and box["ymax"] >= lat - dy
            ):
                files.append(row["assets"]["aws"]["alternate"]["s3"]["href"][5:])
        x, y = ds.field("bbox", "xmin"), ds.field("bbox", "ymin")
        table = pq.read_table(
            files,
            filesystem=fs.S3FileSystem(anonymous=True, region="us-west-2"),
            columns=["geometry", "height", "num_floors", "class", "subtype", "bbox", "facade_color", "facade_material"],
            filters=(x >= lon - dx) & (x < lon + dx) & (y >= lat - dy) & (y < lat + dy),
        )
        pq.write_table(table, path)
    return pq.read_table(path)


def height(row, area, name):
    h, levels = row["height"], row["num_floors"]
    if h and 1 <= h <= 650:
        return h, 1
    if levels and 1 <= levels <= 100:
        return levels * 3.2 + 0.6, 2
    kind = row["class"]
    if kind in ("shed", "garage", "farm_auxiliary") or area < 36:
        return 2.6, 0
    if row["subtype"] in ("industrial", "commercial", "education") or area > 700:
        return 8, 0
    if kind in ("apartments", "hotel", "office"):
        return 10, 0
    if name == "cairo":
        return (14 if area > 130 else 8), 0
    if name in ("geneva", "nyc"):
        return (12 if area > 250 else 6.5), 0
    return 3.8, 0


def wall(row):
    # Bits 0..1 of the tile attribute retain the height source, 2..3
    # classify the wall finish and 4..15 store RGB444 (0 = unspecified).
    material = row["facade_material"]
    finish = {"brick": 2, "glass": 3}.get(material, int(bool(material)))
    color = (row["facade_color"] or "").lstrip("#")
    if len(color) == 6:
        color = color[::2]
    try:
        rgb = max(1, int(color, 16)) if len(color) == 3 else 0
    except ValueError:
        rgb = 0
    return (rgb << 4) | (finish << 2)


def skyline(folder, keys):
    # Each section is an existing tile with only the taller footprints.
    output = bytearray()
    for key in sorted(keys):
        data = gzip.decompress((folder / (key + ".bin")).read_bytes())
        i = 0
        section = bytearray()
        while i < len(data):
            rings, n, indices, decimetres, _ = struct.unpack_from("<5H", data, i)
            end = i + 2 * (5 + rings + 2 * n + indices)
            if decimetres >= 220:
                section.extend(data[i:end])
            i = end
        if section:
            x, y = map(int, key.split("_"))
            output.extend(struct.pack("<hhI", x, y, len(section) // 2))
            output.extend(section)
    (folder / "skyline.bin").write_bytes(gzip.compress(output, mtime=0))


def build(name, lat, lon, radius):
    scale = [111320 * math.cos(math.radians(lat)), 111160]
    tiles, stats = defaultdict(bytearray), Counter()
    table = extract(name, lat, lon, radius)
    if name == "london":
        # Extend the same tile grid east over the Royal Docks and London City
        # Airport. The half-open xmin ranges meet at the original east edge.
        east = 5
        centre = lon + (radius + east) * 1000 / scale[0]
        docks = extract("london-city-airport", lat, centre, east)
        table = pa.concat_tables([table, docks])
    for batch in table.to_batches(4096):
        rows = batch.to_pylist()
        if name == "cairo":
            # Replace Giza landmark footprints with purpose-built geometry.
            excluded = [(31.13421,29.97917),(31.13074,29.97599),(31.12826,29.97251),
                        (31.13760,29.97528),(31.13621,29.97835),(31.13620,29.97786),
                        (31.13619,29.97737),
                        # Temple ruins beside the Sphinx are not modern buildings.
                        (31.1382,29.9748),(31.1382,29.9752),(31.1381,29.9756),
                        (31.13844,29.9752)]
            def monument(box):
                return any(box["xmin"] <= x <= box["xmax"] and box["ymin"] <= y <= box["ymax"]
                           for x,y in excluded)
            rows = [row for row in rows if not monument(row["bbox"])]
        shapes = shapely.from_wkb([r["geometry"] for r in rows])
        for x, y in landmark_points.get(name, ()):
            keep = ~shapely.contains_xy(shapes, x, y)
            rows = [row for row, retain in zip(rows, keep) if retain]
            shapes = shapes[keep]
        shapes = shapely.transform(shapes, lambda a: (a - [lon, lat]) * scale)
        for row, shape in zip(rows, shapely.simplify(shapes, 0.45)):
            for poly in shapely.get_parts(shape):
                if poly.geom_type != "Polygon" or poly.area < 8 or not poly.is_valid:
                    continue
                i, j = (math.floor(v / 1000) for v in poly.centroid.coords[0])
                rings = [
                    np.asarray(r.coords)[:-1] for r in [poly.exterior, *poly.interiors]
                ]
                ends = np.cumsum([len(r) for r in rings], dtype=np.uint32)
                xy = np.rint((np.concatenate(rings) - [i * 1000, j * 1000]) * 10)
                triangles = mapbox_earcut.triangulate_float64(xy, ends)
                if (
                    not len(triangles)
                    or len(triangles) > 65535
                    or np.abs(xy).max() > 32767
                ):
                    continue
                h, source = height(row, poly.area, name)
                stats[source] += 1
                data = tiles[f"{i}_{j}"]
                # Little-endian header, ring ends, decimetre vertices, roof indices.
                data.extend(
                    struct.pack(
                        "<5H", len(ends), len(xy), len(triangles), round(h * 10), source | wall(row)
                    )
                )
                for array in (ends, xy, triangles):
                    data.extend(array.astype("<i2").tobytes())
    folder = out / name
    folder.mkdir(exist_ok=True)
    for tile, data in tiles.items():
        (folder / (tile + ".bin")).write_bytes(gzip.compress(data, mtime=0))
    skyline(folder, tiles)
    print(name, len(tiles), stats, flush=True)
    return dict(name=name, lat=lat, lon=lon, radius=radius, skyline=True, tiles=sorted(tiles))


if __name__ == "__main__":
    (out / "index.json").write_text(json.dumps([build(*city) for city in cities]))
