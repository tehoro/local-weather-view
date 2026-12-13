"""Build the Paris pilot from IGN BD TOPO (Licence Ouverte 2.0) and an illustrative truss model."""

import gzip, math, struct
import numpy as np
import shapely
from shapely.geometry import shape
import requests, time, json, pathlib

url = "https://data.geopf.fr/wfs/ows"
base = {
    "SERVICE": "WFS",
    "VERSION": "2.0.0",
    "REQUEST": "GetFeature",
    "TYPENAMES": "BDTOPO_V3:batiment",
    "OUTPUTFORMAT": "application/json",
    "SRSNAME": "EPSG:4326",
    "BBOX": "48.838,2.263,48.880,2.326,urn:ogc:def:crs:EPSG::4326",
    "PROPERTYNAME": "geometrie,hauteur,altitude_minimale_sol,altitude_minimale_toit",
}
import concurrent.futures

pathlib.Path(".cache/paris").mkdir(exist_ok=True, parents=True)


def tile(n):
    x, y = n % 5, n // 5
    west, south = 2.263 + x * 0.0126, 48.838 + y * 0.0084
    bbox = f"{south},{west},{south+.0084},{west+.0126},urn:ogc:def:crs:EPSG::4326"
    f = pathlib.Path(f".cache/paris/part{n}.json")
    if not f.exists():
        r = requests.get(url, params=dict(base, BBOX=bbox, COUNT=5000), timeout=60)
        d = r.json()
        assert d["numberReturned"] < 5000
        f.write_bytes(r.content)
        print(n, d["numberReturned"], flush=True)


with concurrent.futures.ThreadPoolExecutor(3) as pool:
    list(pool.map(tile, range(25)))

features = {
    f["id"]: f
    for n in range(25)
    for f in json.loads(pathlib.Path(f".cache/paris/part{n}.json").read_bytes())[
        "features"
    ]
}
mesh = bytearray()
vertex = struct.Struct("<hhhh").pack


def tri(a, b, c, kind):
    for x, y, z in (a, b, c):
        mesh.extend(vertex(round(x * 8), round(y * 8), round(z * 8), kind))


def quad(a, b, c, d, kind):
    tri(a, b, c, kind)
    tri(c, d, a, kind)


count = 0
for key in sorted(features):
    f = features[key]
    p = f["properties"]
    base = p["altitude_minimale_sol"]
    h = p["hauteur"]
    if base is None or not h or h > 250:
        continue
    geom = shapely.transform(
        shape(f["geometry"]), lambda a: (a - [2.2945, 48.85826]) * [73240, 111160]
    )
    if geom.distance(shapely.Point(0, 0)) < 73:
        continue
    z = base + h
    variant = int(key.split(".")[-1]) % 6
    for polygon in shapely.get_parts(geom.simplify(0.65)):
        if polygon.area < 15 or not polygon.is_valid:
            continue
        for face in shapely.constrained_delaunay_triangles(polygon).geoms:
            tri(*[(x, y, z) for x, y in list(face.exterior.coords)[:3]], 10 + variant)
        for ring in [polygon.exterior, *polygon.interiors]:
            coords = list(ring.coords)
            for a, b in zip(coords, coords[1:]):
                quad((*a, base - 9), (*b, base - 9), (*b, z), (*a, z), variant)
        count += 1


# Local metres above the Champ de Mars. Beams are rectangular prisms with
# rectangular faces, so even the diagonal lattice has depth from every angle.
def pt(x, y, z):
    a = math.radians(39)
    return np.array(
        [x * math.cos(a) - y * math.sin(a), x * math.sin(a) + y * math.cos(a), z + 34.0]
    )


def beam(a, b, w):
    v = b - a
    if np.linalg.norm(v) < 0.1:
        return
    v = v / np.linalg.norm(v)
    u = np.cross(v, [0, 0, 1] if abs(v[2]) < 0.9 else [1, 0, 0])
    u = u / np.linalg.norm(u) * w * 0.5
    t = np.cross(v, u)
    c = [u + t, u - t, -u - t, -u + t]
    for m, n in zip(c, c[1:] + c[:1]):
        quad(a + m, a + n, b + n, b + m, 20)


def deck(z, r, h):
    for side in (-1, 1):
        quad(
            pt(-r, side * r, z),
            pt(r, side * r, z),
            pt(r, side * r, z + h),
            pt(-r, side * r, z + h),
            21,
        )
        quad(
            pt(side * r, -r, z),
            pt(side * r, r, z),
            pt(side * r, r, z + h),
            pt(side * r, -r, z + h),
            21,
        )
    for t in [z, z + h]:
        quad(pt(-r, -r, t), pt(r, -r, t), pt(r, r, t), pt(-r, r, t), 21)


nodes = [
    (0, 54, 8),
    (14, 49, 7),
    (29, 43, 6),
    (44, 37, 5.8),
    (57, 32, 5.5),
    (73, 27, 5),
    (90, 22, 4.8),
    (105, 18, 4.4),
    (116, 15, 4),
    (130, 12, 3.5),
    (149, 10, 3),
    (170, 8.5, 2.4),
    (194, 7, 2),
    (220, 6, 1.8),
    (245, 5, 1.5),
    (275, 4, 1.3),
]
for sx in [-1, 1]:
    for sy in [-1, 1]:
        for (z, r, w), (zz, rr, ww) in zip(nodes, nodes[1:]):

            def leg(t, i, j):
                a = (1 - t) * r + t * rr
                b = (1 - t) * w + t * ww
                return pt(sx * (a + i * b), sy * (a + j * b), z + (zz - z) * t)

            for i, j in [(1, 1), (-1, 1), (-1, -1), (1, -1)]:
                beam(leg(0, i, j), leg(1, i, j), max(0.72, w * 0.29))
                m, n = -j, i
                for t in [0, 0.5]:
                    beam(leg(t, i, j), leg(t, m, n), max(0.5, w * 0.17))
                    beam(leg(t, i, j), leg(t + 0.5, m, n), max(0.38, w * 0.114))
                    beam(leg(t, m, n), leg(t + 0.5, i, j), max(0.38, w * 0.114))
            if z >= 57:
                for axis in [0, 1]:

                    def panel(t, s):
                        a = (1 - t) * r + t * rr
                        return pt(
                            sx * a * (s if axis else 1),
                            sy * a * (1 if axis else s),
                            z + (zz - z) * t,
                        )

                    beam(panel(0, 1), panel(1, -1), 1.0)
                    beam(panel(0, 1), panel(0, -1), 0.9)
for side in [-1, 1]:
    for axis in [0, 1]:

        def arch(x, z):
            return pt(x, side * 36, z) if axis else pt(side * 36, x, z)

        for x in range(-36, 36, 3):

            def bottom(x):
                return arch(x, 52 - 0.014 * x * x)

            beam(bottom(x), bottom(x + 3), 1.55)
            beam(bottom(x), arch(x, 57), 0.55)
            beam(bottom(x), arch(x + 3, 57), 0.46)
for args in [
    (54, 36, 5),
    (60, 35, 2),
    (112, 21, 4),
    (119, 18, 3),
    (274, 9, 6),
    (282, 7, 4),
    (287, 5, 6),
]:
    deck(*args)
for z, end, width in [(292, 305, 5), (305, 316, 2.7), (316, 330, 1.25)]:
    beam(pt(0, 0, z), pt(0, 0, end), width)
out = pathlib.Path("dist/site/paris.bin")
out.write_bytes(gzip.compress(mesh, compresslevel=6, mtime=0))
print(len(features), count, len(mesh) // 8, out.stat().st_size)
