"""DWD's native ICON-EU grid. Pin a complete UTC cycle before downloading."""

from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta
from pathlib import Path
import re
import threading

import eccodes as ec
import numpy as np
import requests
from requests.adapters import HTTPAdapter
from urllib3.util.retry import Retry

ROOT = "https://opendata.dwd.de/weather/nwp/v1/m/icon-eu/p/"
N = 768608
LAYERS = 74
WINDS = (62, 48, 32)
SHORT = {
    "CLAT": "tlat",
    "CLON": "tlon",
    "HHL": "HHL",
    "FR_LAND": "lsm",
    "QC": "clwmr",
    "QI": "QI",
    "TQR": "tcolr",
    "T": "t",
    "U": "u",
    "V": "v",
    "T_2M": "2t",
    "U_10M": "10u",
    "V_10M": "10v",
    "H_SNOW": "sde",
    "W_SNOW": "sd",
    "SNOW_GSP": "lsfwe",
    "RAIN_GSP": "lsrr",
    "SNOW_CON": "csfwe",
    "RAIN_CON": "crr",
}
_thread = threading.local()


def fetch(url):
    if not hasattr(_thread, "session"):
        s = requests.Session()
        s.mount(
            "https://",
            HTTPAdapter(
                max_retries=Retry(
                    total=3,
                    backoff_factor=1,
                    status_forcelist=[429, 500, 502, 503, 504],
                )
            ),
        )
        _thread.session = s
    r = _thread.session.get(url, timeout=(10, 50))
    r.raise_for_status()
    return r.content


def prefix(field, level):
    return ROOT + field + (f"/lvt1/150/lv1/{level}" if level else "") + "/r/"


def stamp(cycle):
    return datetime.strptime(cycle, "%Y%m%d%H").strftime("%Y-%m-%dT%H%%3A00")


def latest(hours, cadence, prefix=prefix):
    # New runs appear before their requested lead time is ready.
    directory = fetch(prefix("QC", LAYERS)).decode()
    cycles = set(re.findall(r'href="(\d{4}-\d\d-\d\dT\d\d)(?:%3A|:)00/"', directory))
    for run in sorted(cycles, reverse=True):
        dt = datetime.strptime(run, "%Y-%m-%dT%H")
        if dt.hour % cadence:
            continue
        cycle = dt.strftime("%Y%m%d%H")
        for field, level in [
            ("QC", LAYERS),
            ("QI", LAYERS),
            ("T", 1),
            ("SNOW_GSP", None),
            ("TQR", None),
        ]:
            try:
                listing = fetch(prefix(field, level) + stamp(cycle) + "/s/").decode()
            except requests.HTTPError as exc:
                if exc.response is not None and exc.response.status_code == 404:
                    break
                raise
            if not all(f"PT{k:03}H00M.grib2" in listing for k in range(1, hours + 1)):
                break
        else:
            return cycle
    raise RuntimeError("No complete DWD cycle found")


CLOUD_LEVELS = (69, 64, 60, 54, 50, 44, 38, 32, 26, 20)
CLOUD_FIELDS = ("CLCL", "CLCM", "CLCH", "HBAS_CON", "HTOP_CON", "TQC", "TQI")
SHORT.update({k: k for k in (*CLOUD_FIELDS, "TQC_DIA", "TQI_DIA")}, CLC="ccl")


def jobs(hour):
    if not hour:
        yield from ((f, None) for f in ("CLAT", "CLON", "FR_LAND"))
        yield from (("HHL", l) for l in range(1, LAYERS + 2))
        return
    yield from (
        (f, None)
        for f in (
            "T_2M",
            "U_10M",
            "V_10M",
            "H_SNOW",
            "W_SNOW",
            "TQR",
            "RAIN_GSP",
            "RAIN_CON",
            "SNOW_GSP",
            "SNOW_CON",
        )
    )
    yield from ((f, None) for f in CLOUD_FIELDS)
    yield from (("CLC", l) for l in CLOUD_LEVELS)
    yield from ((f, l) for l in WINDS for f in ("U", "V"))
    yield from ((f, l) for l in range(1, LAYERS + 1) for f in ("QC", "QI", "T"))


def decode(data, cycle, hour, field, level, points=N):
    g = ec.codes_new_from_message(data)
    try:
        get = lambda key: ec.codes_get(g, key)
        dt = datetime.strptime(cycle, "%Y%m%d%H") + timedelta(hours=hour)
        accum = field in ("RAIN_CON", "SNOW_CON", "RAIN_GSP", "SNOW_GSP")
        if (
            get("totalLength") != len(data)
            or get("gridType") != "unstructured_grid"
            or get("numberOfPoints") != points
            or get("numberOfMissing") != 0
            or get("shortName") != SHORT[field]
            or get("dataDate") != int(cycle[:8])
            or get("dataTime") != int(cycle[8:]) * 100
            or get("validityDate") != int(dt.strftime("%Y%m%d"))
            or get("validityTime") != dt.hour * 100
            or get("stepType") != ("accum" if accum else "instant")
            or (accum and str(get("startStep")) not in ("0", "0m"))
            or (level and get("level") != level)
        ):
            raise ValueError(
                f"Unexpected {field} GRIB from {cycle} T+{hour}, level {level}"
            )
        values = ec.codes_get_values(g).astype("<f4")
        if not np.isfinite(values).all():
            raise ValueError("Nonfinite " + field)
        return get("uuidOfHGrid"), values
    finally:
        ec.codes_release(g)


class Source:
    def __init__(self, root, cycle, workers=5):
        self.root = Path(root) / cycle
        self.cycle = cycle
        self.workers = workers
        self.grid = None

    def path(self, hour, field, level):
        return (
            self.root / str(hour) / (field + (f"-{level}" if level else "") + ".grib2")
        )

    def download(self, hour):
        (self.root / str(hour)).mkdir(exist_ok=True, parents=True)

        def one(pair):
            field, level = pair
            path = self.path(hour, field, level)
            if path.exists():
                return 0
            url = prefix(field, level) + stamp(self.cycle) + f"/s/PT{hour:03}H00M.grib2"
            data = fetch(url)
            if not data.startswith(b"GRIB") or not data.endswith(b"7777"):
                raise ValueError("Incomplete GRIB at " + url)
            tmp = path.with_suffix(".part")
            tmp.write_bytes(data)
            tmp.replace(path)
            return len(data)

        with ThreadPoolExecutor(self.workers) as pool:
            print(
                "Downloaded",
                self.cycle,
                hour,
                sum(pool.map(one, jobs(hour))),
                "bytes",
                flush=True,
            )

    def read(self, hour, field, level=None):
        p = self.path(hour, field, level)
        try:
            grid, values = decode(p.read_bytes(), self.cycle, hour, field, level)
        except Exception:
            p.unlink(missing_ok=True)  # retry a bad cached message on next invocation
            raise
        if self.grid is not None and grid != self.grid:
            raise ValueError("Inconsistent DWD grids")
        self.grid = grid
        return values
