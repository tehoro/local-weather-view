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
    ("dc", 38.898, -77.035, 6),
    ("toronto", 43.657, -79.388, 6),
    ("ottawa", 45.421, -75.696, 5),
    ("halifax", 44.65, -63.58, 5),
    ("boston", 42.359, -71.09, 7),
    ("sf", 37.775, -122.429, 10),
    ("la", 34.072, -118.306, 12),
    ("nyc", 40.724, -73.97, 12),
    ("wellington", -41.298, 174.78, 6),
    ("auckland", -36.864, 174.766, 8),
    ("geneva", 46.203, 6.145, 6),
    ("london", 51.51, -0.105, 9),
    ("reading", 51.445, -0.959, 5),
    ("bonn", 50.725, 7.111, 5),
    ("bologna", 44.51, 11.345, 5),
    ("exeter", 50.724, -3.505, 5),
    ("cairo", 30.02, 31.195, 9),
    ("rome", 41.895, 12.49, 8),
    ("singapore", 1.335, 103.84, 15),
    ("boulder", 40.015, -105.2705, 8),
    ("denver", 39.744, -104.994, 12),
]
# Interior points of footprints replaced by custom models or excluded as
# artefacts. Test the actual polygons to preserve nearby buildings.
landmark_points = {
    # Robert-Schuman-Platz office wings and the former tobacco factory halls.
    "bonn": [(7.1378473, 50.7074146), (7.1390668, 50.7069008)],
    "bologna": [(11.3598772, 44.5203615)],
    # Shinfield Park, former TOB1 at Whiteknights, Cathedral and FitzRoy Road
    "reading": [(-0.9512739, 51.4195946), (-0.9345406, 51.4396742)],
    "exeter": [(-3.5298454, 50.7225231), (-3.4744726, 50.7273503)],
    "dc": [
        (-77.00905, 38.88981), (-77.03655, 38.89768), (-77.03655, 38.89785),
        (-77.03524, 38.88948), (-77.05017, 38.88927), (-77.03655, 38.88140),
    ],
    "toronto": [(-79.387087, 43.642590)],
    "ottawa": [(-75.699635, 45.424794)],
    "halifax": [(-63.577622, 44.647456)],
    "boston": [
        (-71.089340, 42.360319),  # Green Building
        (-71.082507, 42.347172),  # Prudential
        (-71.075206, 42.349211),  # 200 Clarendon
    ],
    "sf": [(-122.402786, 37.795166), (-122.453063, 37.755242)],  # Pyramid and Sutro Tower
    "boulder": [
        (-105.274359, 39.978277), (-105.274866, 39.977890),  # NCAR Mesa Lab
        (-105.293156, 39.987303),  # Spurious 29.7 m block on the Flatirons ridge
    ],
    "denver": [(-104.996559, 39.742484)],  # Colorado Convention Center
}
# Survey centre, radius in km, display name, landmark, model anchor (lat/lon),
# interior footprint point (lon/lat), corrected podium height (0 replaces).
expansion = {
    "sydney": [-33.862, 151.21, 7, "Sydney", "Sydney Opera House"],
    "melbourne": [-37.817, 144.966, 6, "Melbourne", "Eureka Tower"],
    "brisbane": [-27.47, 153.026, 5, "Brisbane", "Story Bridge"],
    "perth": [-31.954, 115.858, 5, "Perth", "The Bell Tower"],
    "adelaide": [-34.925, 138.6, 5, "Adelaide", "Adelaide Oval"],
    "canberra": [-35.296, 149.129, 5, "Canberra", "Parliament House"],
    "hobart": [-42.882, 147.331, 4, "Hobart", "Wrest Point"],
    "darwin": [-12.456, 130.841, 4, "Darwin", "Parliament House"],
    "goldcoast": [-28.006, 153.427, 5, "Gold Coast", "Q1 Tower"],
    "newcastle": [-32.927, 151.773, 4, "Newcastle", "Nobbys Lighthouse"],

    "vancouver": [49.28456, -123.11192, 4, "Vancouver", "Vancouver Lookout", 49.2847815, -123.1120692, -123.11206429, 49.28476745, 32],
    "victoria": [48.41945, -123.37027, 3, "Victoria", "British Columbia Parliament", 48.4194072, -123.3702896, -123.37029565, 48.41938275, 17],
    "calgary": [51.04431, -114.06308, 4, "Calgary", "Calgary Tower", 51.0443004, -114.0631361, -114.06313469, 51.04429985, 0],
    "edmonton": [53.5455, -113.4966, 4, "Edmonton", "Stantec Tower", 53.5450062, -113.4964338, -113.49648764, 53.5450338, 22],
    "winnipeg": [49.88453, -97.1472, 4, "Winnipeg", "Manitoba Legislative Building", 49.8844689, -97.1468525, -97.14681488, 49.88447225, 23],
    "montreal": [45.50035, -73.6029, 5, "Montréal", "Saint Joseph’s Oratory", 45.4920245, -73.616811, -73.61669922, 45.4920517, 24],
    "quebec": [46.81192, -71.20505, 4, "Québec City", "Château Frontenac", 46.8118369, -71.2054221, -71.20514376, 46.81181745, 34],
    "seattle": [47.62051, -122.34928, 4, "Seattle", "Space Needle", 47.6205063, -122.3493036, -122.3493036, 47.6205131, 0],
    "portland": [45.5464, -122.7265, 5, "Portland", "Pittock Mansion", 45.5252085, -122.716274, -122.7162395, 45.5251956, 9],
    "chicago": [41.87887, -87.63591, 5, "Chicago", "Willis Tower", 41.8787349, -87.6359606, -87.63596121, 41.87873805, 17],
    "stlouis": [38.62469, -90.18478, 4, "St Louis", "Gateway Arch", 38.6246989, -90.1849346, -90.18496372, 38.62462575, 0],
    "minneapolis": [44.97676, -93.27002, 4, "Minneapolis", "IDS Center", 44.9761346, -93.2719525, -93.27202063, 44.97612025, 18],
    "milwaukee": [43.04045, -87.91022, 4, "Milwaukee", "City Hall", 43.0417683, -87.9097653, -87.90975157, 43.04170515, 27],
    "detroit": [42.32875, -83.03982, 4, "Detroit", "Renaissance Center", 42.3292035, -83.0395391, -83.03966287, 42.3289158, 18],
    "philadelphia": [39.95238, -75.16361, 4, "Philadelphia", "City Hall", 39.9524048, -75.1635911, -75.16298929, 39.9523995, 30],
    "baltimore": [39.28935, -76.6107, 4, "Baltimore", "Baltimore City Hall", 39.2908782, -76.6107078, -76.6107116, 39.2908833, 19],
    "atlanta": [33.749, -84.3882, 4, "Atlanta", "Georgia State Capitol", 33.7490611, -84.388162, -84.38817113, 33.7490553, 29],
    "miami": [25.78047, -80.18945, 4, "Miami", "Freedom Tower", 25.780291, -80.1897125, -80.1897137, 25.7803119, 19],
    "lasvegas": [36.14753, -115.15655, 5, "Las Vegas", "The STRAT", 36.1474091, -115.1555204, -115.15552077, 36.14740965, 0],
    "dallas": [32.77556, -96.80896, 4, "Dallas", "Reunion Tower", 32.7753584, -96.808945, -96.80894492, 32.7753537, 0],
    "houston": [29.76025, -95.36385, 4, "Houston", "JPMorgan Chase Tower", 29.7603991, -95.3640052, -95.36399633, 29.76032045, 0],
    "austin": [30.27467, -97.74035, 4, "Austin", "Texas State Capitol", 30.2747013, -97.740337, -97.74051712, 30.27469115, 35],
    "sanantonio": [29.41893, -98.48362, 4, "San Antonio", "Tower of the Americas", 29.4190536, -98.4835778, -98.48357342, 29.41908245, 7],
    "sandiego": [32.7311, -117.1521, 4, "San Diego", "California Tower", 32.7317431, -117.152375, -117.15237924, 32.73177355, 19],
    "saltlake": [40.77739, -111.88817, 4, "Salt Lake City", "Utah State Capitol", 40.7774093, -111.8882178, -111.88821732, 40.7773958, 27],
    "edinburgh": [55.95239, -3.19328, 4, "Edinburgh", "Scott Monument", 55.9523621, -3.1932586, -3.19325632, 55.9523603, 0],
    "glasgow": [55.86112, -4.2506, 4, "Glasgow", "City Chambers", 55.8609289, -4.2482657, -4.24787782, 55.8609173, 23],
    "manchester": [53.47598, -2.2503, 4, "Manchester", "Beetham Tower", 53.4753878, -2.2505396, -2.25053429, 53.47543595, 0],
    "birmingham": [52.4835, -1.9036, 4, "Birmingham", "BT Tower", 52.483419, -1.90443, -1.90443, 52.483419, -1],
    "liverpool": [53.40582, -2.9957, 4, "Liverpool", "Royal Liver Building", 53.4058403, -2.9958548, -2.99584314, 53.4058473, 53],
    "cardiff": [51.48538, -3.17885, 3, "Cardiff", "City Hall", 51.485266, -3.1787668, -3.17879194, 51.48527135, 22],
    "belfast": [54.59656, -5.93009, 3, "Belfast", "City Hall", 54.5964447, -5.9299667, -5.92950675, 54.5964356, 22],
    "dublin": [53.34981, -6.26025, 4, "Dublin", "Spire of Dublin", 53.3498011, -6.2602542, -6.26025417, 53.3498019, 0],
    "lisbon": [38.69158, -9.21598, 4, "Lisbon", "Belém Tower", 38.6915978, -9.2159221, -9.21592881, 38.691586, 9],
    "madrid": [40.41536, -3.71432, 4, "Madrid", "Almudena Cathedral", 40.4157526, -3.7144685, -3.71458864, 40.4157107, 25],
    "barcelona": [41.40363, 2.17436, 4, "Barcelona", "Sagrada Família", 41.4035367, 2.1743378, 2.17442828, 41.4035046, 32],
    "amsterdam": [52.37315, 4.8913, 4, "Amsterdam", "Royal Palace", 52.3731483, 4.8913361, 4.89133628, 52.3731449, 22],
    "rotterdam": [51.90544, 4.46664, 4, "Rotterdam", "Euromast", 51.9053985, 4.46661, 4.46660443, 51.90540465, 0],
    "brussels": [50.84661, 4.35167, 4, "Brussels", "Town Hall", 50.846481, 4.3515418, 4.35149037, 50.846463, 23],
    "berlin": [52.52082, 13.40942, 5, "Berlin", "Fernsehturm", 52.5208199, 13.4094214, 13.40942137, 52.5208279, 0],
    "hamburg": [53.54383, 9.98434, 4, "Hamburg", "Elbphilharmonie", 53.5413306, 9.9842501, 9.98420578, 53.54129165, 37],
    "munich": [48.1386, 11.5736, 4, "Munich", "Frauenkirche", 48.1385853, 11.5735964, 11.57359201, 48.1385821, 37],
    "cologne": [50.9413, 6.9583, 4, "Cologne", "Cologne Cathedral", 50.941311, 6.9580884, 6.958138, 50.9413035, 38],
    "frankfurt": [50.11097, 8.67416, 4, "Frankfurt", "Commerzbank Tower", 50.1111769, 8.6743616, 8.67436293, 50.1112378, 0],
    "vienna": [48.20845, 16.3731, 4, "Vienna", "St Stephen’s Cathedral", 48.2084813, 16.3731662, 16.37312685, 48.2084923, 28],
    "prague": [50.081, 14.4511, 4, "Prague", "Žižkov Television Tower", 50.081022, 14.4510564, 14.45105642, 50.08102025, 0],
    "budapest": [47.50712, 19.0456, 4, "Budapest", "Hungarian Parliament", 47.5070841, 19.0457596, 19.04591861, 47.50704955, 26],
    "warsaw": [52.23184, 21.00598, 4, "Warsaw", "Palace of Culture and Science", 52.2317193, 21.0059546, 21.00579786, 52.2317657, 28],
    "copenhagen": [55.6761, 12.56935, 4, "Copenhagen", "City Hall", 55.6752906, 12.570271, 12.56979153, 55.67526285, 21],
    "stockholm": [59.3275, 18.0545, 4, "Stockholm", "Stockholm City Hall", 59.3274625, 18.0547588, 18.05421485, 59.3274942, 24],
    "oslo": [59.9118, 10.7336, 4, "Oslo", "Oslo City Hall", 59.9120143, 10.7336515, 10.73372469, 59.91208055, 25],
    "helsinki": [60.17042, 24.95217, 4, "Helsinki", "Helsinki Cathedral", 60.1703787, 24.9521829, 24.95217987, 60.17042175, 25],
    "milan": [45.46418, 9.19193, 4, "Milan", "Milan Cathedral", 45.4641864, 9.1915991, 9.19161208, 45.4641669, 29],
    "florence": [43.77327, 11.2564, 3, "Florence", "Florence Cathedral", 43.7731282, 11.2566275, 11.25657418, 43.77310145, 25],
    "zurich": [47.37009, 8.54415, 3, "Zürich", "Grossmünster", 47.3701003, 8.5439756, 8.54391148, 47.3701214, 24],
    "santamonica": [34.0095, -118.497, 3, "Santa Monica", "Santa Monica Pier", 34.0082275, -118.497834, -118.49783405, 34.0082275, 0],
    "christchurch": [-43.53, 172.636, 5, "Christchurch", "Christchurch Cathedral"],
    "dunedin": [-45.874, 170.503, 4, "Dunedin", "Dunedin Railway Station"],
    "hamilton": [-37.788, 175.283, 4, "Hamilton", "Hamilton"],
    "tauranga": [-37.662, 176.174, 5, "Tauranga and Mount Maunganui", "Tauranga / Mount Maunganui"],
    "newplymouth": [-39.057, 174.05, 5, "New Plymouth", "Wind Wand"],
    "palmerston": [-40.355, 175.611, 3, "Palmerston North", "Palmerston North"],
    "lowerhutt": [-41.21, 174.907, 3, "Lower Hutt", "Lower Hutt"],
}
cities.extend((n,*v[:3]) for n,v in expansion.items())
podiums = {}
for n,v in expansion.items():
    if len(v) < 10 or v[9] < 0:
        continue
    if v[9] == 0:
        landmark_points[n] = [(v[7],v[8])]
    else:
        podiums[n] = [(v[7],v[8],v[9])]
landmark_points["london"] = [(-0.1196765, 51.5033416), (-0.08647409, 51.5043655), (-0.08033253, 51.514497), (-0.12457485, 51.50069435), (-0.12536062, 51.49833085)]
podiums["london"] = [(-0.12448125, 51.49938705, 22)]
# Custom shells, towers and civic buildings replace the corresponding footprints.
podiums["sydney"]=[(151.20893,-33.87045,31)]
podiums["goldcoast"]=[(153.4294,-28.0061,12)]
landmark_points.update({
    "sydney":[(151.2153,-33.85678)],
    "perth":[(115.858221,-31.958975)],
    "canberra":[(149.1245,-35.308)],
    "hobart":[(147.336525,-42.9027)],
    "darwin":[(130.8432,-12.4666)],
    "newcastle":[(151.798363,-32.918711),(151.798404,-32.918567),(151.798367,-32.918475)],
    "wellington":[(174.7766259,-41.2784447),(174.7684852,-41.2838574)],
    "newplymouth":[(174.027466,-39.0573497)],
})
podiums["wellington"]=[(174.7763512,-41.2778342,20)]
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
    # The mall enclosing the Prudential Tower is a podium. The separate
    # tower footprints already supply the tall portions of the complex.
    if name == "boston" and area > 30000 and row["height"] == 115.5 and row["bbox"]["xmin"] < -71.083 < row["bbox"]["xmax"]:
        return 16, 0
    if name == "ottawa" and 9500 < area < 10000 and row["bbox"]["xmin"] < -75.700 < row["bbox"]["xmax"] and row["height"] == 1:
        return 26, 0  # Centre Block, separate from Peace Tower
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
        for x,y,h in podiums.get(name, ()):
            for k in np.flatnonzero(shapely.contains_xy(shapes,x,y)):
                rows[k]["height"] = h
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
    extra = {}
    if name in expansion:
        entry = expansion[name]
        extra = dict(label=entry[3], landmark=entry[4], anchor=entry[5:7])
    if name in ("london","wellington","newplymouth"):
        extra["revision"] = 3
    return dict(**extra,name=name, lat=lat, lon=lon, radius=radius, skyline=True, tiles=sorted(tiles))


if __name__ == "__main__":
    (out / "index.json").write_text(json.dumps([build(*city) for city in cities]))
