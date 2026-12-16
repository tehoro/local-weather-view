"""DWD global ICON, main islands of NZ. Run on GitHub, one hour at a time."""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import numpy as np

import icon_eu_source as dwd
from export_icon_eu import export, validate
from forecast_host import commit

ROOT = Path(__file__).resolve().parents[1] / ".cache/iconz"
END = 36
POINTS = 2949120
OFFSET = 120 - dwd.LAYERS
# Local level 1 is global level 47 (~22.8 km), 74 is the surface layer.
# More temperature samples near the ground, where inversions are common.
TEMPS = sorted({*range(1, 60, 4), *range(60, 71, 2), 71, 72, 73, 74})
# Leave a halo for the moving volume, including the southern and eastern coasts.
AREA = [[-48, 165], [-33, 165], [-33, 179.5], [-48, 179.5], [-48, 165]]


def prefix(field, level):
    return dwd.prefix(field, level + OFFSET if level else None).replace("/icon-eu/", "/icon/")


def latest(hours, cadence):
    return dwd.latest(hours, cadence, prefix)


def subset(lat, lon):
    return np.flatnonzero((lat >= -49) & (lat <= -32) & (lon >= 164) & (lon < 180))


def interpolate(values, heights):
    for a, b in zip(TEMPS, TEMPS[1:]):
        for i in range(a + 1, b):
            f = (heights[a-1] - heights[i-1]) / (heights[a-1] - heights[b-1])
            values["T", i] = values["T", a] + f * (values["T", b] - values["T", a])


class Source:
    def __init__(self, cycle):
        self.cycle = cycle
        self.grid = None
        self.indices = None

    def read(self, hour, field, level=None):
        if self.hour != hour:
            raise ValueError("Wrong forecast hour")
        return self.values[field, level]

    def download(self, hour):
        self.hour = hour
        self.values = {}

        def get(pair):
            field, level = pair
            url = prefix(field, level) + dwd.stamp(self.cycle) + f"/s/PT{hour:03}H00M.grib2"
            raw = dwd.fetch(url)
            grid, x = dwd.decode(raw, self.cycle, hour, field,
                                 level + OFFSET if level else None, POINTS)
            if self.grid is None:
                self.grid = grid
            if self.grid != grid:
                raise ValueError("DWD grid changed mid-run")
            self.values[pair] = x if self.indices is None else x[self.indices]
            return len(raw)

        jobs = [p for p in dwd.jobs(hour) if p[0] != "T" or p[1] in TEMPS]
        if not hour:
            for field in ("CLAT", "CLON"):
                get((field, None))
                jobs.remove((field, None))
            self.indices = subset(self.read(0, "CLAT"), self.read(0, "CLON"))
            if not 12000 < len(self.indices) < 18000:
                raise ValueError("Unexpected NZ grid extent")
            for k in self.values:
                self.values[k] = self.values[k][self.indices]
        with ThreadPoolExecutor(6) as pool:
            total = sum(pool.map(get, jobs))
        print("NZ subset", self.cycle, hour, len(self.indices), total, "bytes", flush=True)
        if hour:
            interpolate(self.values, self.heights)
        else:
            half = np.stack([self.read(0, "HHL", i) for i in range(1, dwd.LAYERS + 2)])
            self.heights = (half[:-1] + half[1:]) * 0.5
            if self.heights[0].min() < 16000 or not (np.diff(half, axis=0) < 0).all():
                raise ValueError("Incomplete vertical coverage")


def update(args):
    source = Source(args.run)
    base = ROOT / "routine"
    site = base / "site"
    export(source, site / args.run, base / "scratch", END, area=AREA)
    validate(site, args.run, list(range(1, END + 1)), model="icon-nz", points=len(source.indices))
    commit(site, args.run, END)
