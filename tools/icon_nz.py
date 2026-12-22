"""DWD global ICON, Australia and New Zealand. Run on GitHub, one hour at a time."""
import json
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


AU_AREA = [[-45, 111], [-8, 111], [-8, 161], [-45, 161], [-45, 111]]
AU_SITE = ROOT.parent / "iconau/routine/site"


def australia(lat, lon):
    return np.flatnonzero((lat >= -46) & (lat < -7) & (lon >= 110) & (lon < 162))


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
        if hour:
            jobs.extend([("TQC_DIA", None), ("TQI_DIA", None)])
        if not hour:
            for field in ("CLAT", "CLON"):
                get((field, None))
                jobs.remove((field, None))
            self.indices = subset(self.read(0, "CLAT"), self.read(0, "CLON"))
            if not 12000 < len(self.indices) < 18000:
                raise ValueError("Unexpected NZ grid extent")
            au = australia(self.read(0, "CLAT"), self.read(0, "CLON"))
            if not 110000 < len(au) < 200000:
                raise ValueError("Unexpected Australian grid extent")
            self.counts = (len(self.indices), len(au))
            self.indices = np.concatenate([self.indices, au])
            for k in self.values:
                self.values[k] = self.values[k][self.indices]
        with ThreadPoolExecutor(6) as pool:
            total = sum(pool.map(get, jobs))
        print("NZ and AU subsets", self.cycle, hour, len(self.indices), total, "bytes", flush=True)
        if hour:
            interpolate(self.values, self.heights)
        else:
            half = np.stack([self.read(0, "HHL", i) for i in range(1, dwd.LAYERS + 2)])
            self.heights = (half[:-1] + half[1:]) * 0.5
            if self.heights[0].min() < 16000 or not (np.diff(half, axis=0) < 0).all():
                raise ValueError("Incomplete vertical coverage")


def split_regions(folder, au):
    """Separate the disjoint 2-degree tiles after one global download per field."""
    meta = json.loads((folder / "manifest.json").read_text())
    tiles = meta["tiles"]
    nz_tiles = [t for t in tiles if int(t.split("_")[0]) >= 164]
    au_tiles = [t for t in tiles if int(t.split("_")[0]) < 162]
    if not nz_tiles or not au_tiles or len(nz_tiles) + len(au_tiles) != len(tiles):
        raise ValueError("Unexpected regional boundaries")
    diagnostics = [str(100 + h) for h in meta["steps"]] if meta.get("cloudDiagnostics") else []
    for group in ["grid", "wind", "series", "200", *map(str, meta["steps"]), *diagnostics]:
        (au / group).mkdir(parents=True, exist_ok=True)
        for tile in au_tiles:
            name = tile + ".bin"
            (folder / group / name).rename(au / group / name)
    (au / "area.json").write_text(json.dumps(AU_AREA))
    (au / "manifest.json").write_text(json.dumps(dict(meta, tiles=au_tiles, model="icon-au")))
    (folder / "manifest.json").write_text(json.dumps(dict(meta, tiles=nz_tiles)))


def update(args):
    source = Source(args.run)
    base = ROOT / "routine"
    site = base / "site"
    export(source, site / args.run, base / "scratch", END, area=AREA)
    split_regions(site / args.run, AU_SITE / args.run)
    for root, region, count in zip((site, AU_SITE), ("icon-nz", "icon-au"), source.counts):
        validate(root, args.run, list(range(1, END + 1)), model=region, points=count)
        commit(root, args.run, END)
