"""Generate the camera, solar direction and point samples for each forecast time."""

from datetime import datetime, timedelta, timezone
from math import pi, sin, cos, radians
from pathlib import Path
import json
import numpy as np
from scipy.spatial import cKDTree
from probe import messages
import eccodes as ec
from geo import steps, cycle
from scene_geo import lat, lon, a, b, distance, point


def solar(t):
    g = 2 * pi / 365 * (t.timetuple().tm_yday - 1 + (t.hour - 12) / 24)
    e = 229.18 * (
        0.000075
        + 0.001868 * cos(g)
        - 0.032077 * sin(g)
        - 0.014615 * cos(2 * g)
        - 0.040849 * sin(2 * g)
    )
    d = (
        0.006918
        - 0.399912 * cos(g)
        + 0.070257 * sin(g)
        - 0.006758 * cos(2 * g)
        + 0.000907 * sin(2 * g)
        - 0.002697 * cos(3 * g)
        + 0.00148 * sin(3 * g)
    )
    h = radians((t.hour * 60 + e) / 4 + lon - 180)
    l = radians(lat)
    east = -cos(d) * sin(h)
    north = sin(d) * cos(l) - cos(d) * cos(h) * sin(l)
    return [
        east * a + north * b,
        -east * b + north * a,
        sin(l) * sin(d) + cos(l) * cos(d) * cos(h),
    ]


def values(name, k=None):
    for h in messages(Path("..") / name):
        if k is not None:
            for key, v in zip(
                ["dataDate", "dataTime", "endStep"],
                [int(cycle[:8]), int(cycle[8:]) * 100, k],
            ):
                if ec.codes_get(h, key) != v:
                    raise ValueError(name)
            if (
                name.startswith(("SNOW_GSP", "RAIN_GSP"))
                and ec.codes_get(h, "startStep") != 0
            ):
                raise ValueError(name)
        elif ec.codes_get(h, "shortName") != "h":
            continue
        return ec.codes_get_values(h)[grid["idx"]]
    raise ValueError(name)


grid = np.load("grid.npz")
tree = cKDTree(np.c_[grid["X"], grid["Y"]])
az = np.radians(np.arange(3600) * 0.1)
r = np.array([0, 2, 4, 6, 8.45])
x = np.outer(np.sin(az), r).ravel()
y = np.outer(np.cos(az), r).ravel()
idx, cells = np.unique(
    tree.query(np.c_[x * a + y * b, -x * b + y * a])[1], return_inverse=True
)
z = values("horizontal_constants_icon-ch1-eps.grib2")
village, summit = tree.query([[0, 0], [distance, 0]])[1]


def sample(v, k):
    return values(f"{v}{k:02}", k)


def amount(k):
    if k == 0:
        return np.zeros(len(idx))
    return sample("SNOW_GSP", k)[idx]


amounts = [amount(k) for k in [steps[0] - 1, *steps]]
swath = dict(
    cells=cells.tolist(),
    z=z[idx].round().astype(int).tolist(),
    amount=[v.tolist() for v in amounts],
)
run = datetime.strptime(cycle, "%Y%m%d%H").replace(tzinfo=timezone.utc)
times = [run + timedelta(hours=k) for k in steps]


def stamp(t):
    return t.strftime("%Y-%m-%dT%H:%M:%SZ")


base = point["base"] if point else int(Path("../../terrain/base.txt").read_text())
config = dict(
    id="grindelwald",
    place="Grindelwald",
    target="Eiger",
    lat=lat,
    lon=lon,
    bearing=float(np.degrees(np.arctan2(a, b)) % 360),
    pitch=22,
    fov=49,
    model="icon-ch1",
    zone="Europe/Zurich",
    run=stamp(run),
    times=list(map(stamp, times)),
    base=base,
    eye=base + 4,
    modelHeights=[round(z[village]), round(z[summit])],
    patch=dict(width=4096, height=2048, dx=0.002, x=500, y=1024),
    defaultHour=min(1, len(steps) - 1),
)
if point:
    config.update(point)
    config.update(
        id="selector",
        place=f"{lat:.5f}°, {lon:.5f}°",
        target="Initial view",
        pitch=point["pitch"],
        fov=66,
        defaultHour=0,
        partial=Path("partial").exists(),
    )
weather = []
snow = []
for j, k in enumerate(steps):
    u, v, temp, depth, cover = [
        sample(var, k) for var in ["U_10M", "V_10M", "T_2M", "H_SNOW", "SNOWC"]
    ]
    rain = None
    if all(not i or Path(f"../RAIN_GSP{i:02}").exists() for i in [k - 1, k]):
        rain = max(
            0.0,
            sample("RAIN_GSP", k)[village]
            - (sample("RAIN_GSP", k - 1)[village] if k > 1 else 0.0),
        )
    weather.append(
        [
            max(0, (amounts[j + 1] - amounts[j])[cells[0]]),
            temp[village] - 273.15,
            (u * a + v * b)[village],
            (-u * b + v * a)[village],
            depth[village] * 100,
            rain,
        ]
    )
    snow.append(
        [f"{cover[i]:.0f}% · {depth[i] * 100:.1f} cm" for i in (village, summit)]
    )
data = dict(sun=[solar(t) for t in times], weather=weather, snow=snow, swath=swath)
Path("site/data.js").write_text(
    "\n".join(
        f"const {k}=" + json.dumps(v, allow_nan=False) + ";" for k, v in data.items()
    )
)
Path("site/scene.json").write_text(json.dumps(config, indent=2))
print(config, weather)
