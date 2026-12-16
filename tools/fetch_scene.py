"""Demand-driven input cache for the Grindelwald integration trial."""

from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from pathlib import Path
from time import monotonic, sleep
import requests
from probe import url_for

root = Path(".cache")


def download(job):
    name, resolve = job
    target = root / name
    if target.exists():
        return 0
    target.parent.mkdir(parents=True, exist_ok=True)
    temp = target.with_suffix(".part")
    for attempt in range(3):
        try:
            with requests.get(resolve(), stream=True, timeout=90) as r:
                r.raise_for_status()
                with temp.open("wb") as f:
                    for chunk in r.iter_content(262144):
                        f.write(chunk)
                if not temp.stat().st_size:
                    raise ValueError()
                temp.replace(target)
                return target.stat().st_size
        except (requests.RequestException, ValueError, KeyError):
            temp.unlink(missing_ok=True)
            sleep(5 * 2**attempt)
    raise RuntimeError(f"Unable to retrieve {name}")


def batch(label, jobs):
    start = monotonic()
    with ThreadPoolExecutor(5) as pool:
        sizes = list(pool.map(download, jobs))
    print(
        label,
        len(jobs),
        sum(sizes),
        "new bytes",
        round(monotonic() - start, 2),
        "s",
        flush=True,
    )


def forecast(run, step):
    jobs = []
    variables = "QC QI QS QR TQC TQI TQS TQR W_SNOW SNOWC SNOW_GSP RAIN_GSP H_SNOW T_2M U_10M V_10M".split()
    for v in variables:
        for k in [step - 1, step] if v in ("SNOW_GSP", "RAIN_GSP") else [step]:
            if k == 0:  # Accumulation since initialisation is zero at step zero.
                continue
            valid = run + timedelta(hours=k)
            name = (
                run.strftime("%Y%m%d%H/")
                + f"{v}{k:02}"
                + (".grb" if v in ("QC", "QI", "QS", "QR") else "")
            )
            stamp = "%Y-%m-%dT%H:%M:%SZ"
            jobs.append(
                (
                    name,
                    lambda v=v, t=valid: url_for(
                        v, run.strftime(stamp), t.strftime(stamp)
                    ),
                )
            )
    batch("ICON", [job for job in jobs if "/RAIN_GSP" not in job[0]])
    # Rain is an optional chart series. A missing rain field must not block a scene.
    try:
        batch("Rain", [job for job in jobs if "/RAIN_GSP" in job[0]])
    except RuntimeError as exc:
        print(exc, flush=True)


def terrain():
    jobs = []
    for lon in (7, 8):
        tile = f"Copernicus_DSM_COG_10_N46_00_E{lon:03}_00_DEM"
        jobs.append(
            (
                f"dem/{lon}.tif",
                lambda t=tile: (
                    f"https://copernicus-dem-30m.s3.amazonaws.com/{t}/{t}.tif"
                ),
            )
        )
    url = "https://data.geo.admin.ch/api/stac/v1/collections/ch.swisstopo.swissalti3d/items?bbox=7.95,46.54,8.10,46.67&limit=1000"
    assets = {}
    while url:
        r = requests.get(url, timeout=30)
        r.raise_for_status()
        page = r.json()
        for feature in page["features"]:
            for name, item in feature["assets"].items():
                if name.endswith("_2_2056_5728.tif"):
                    cell = name.split("_")[2]
                    if cell not in assets or name > assets[cell][0]:
                        assets[cell] = (name, item["href"])
        url = next((s["href"] for s in page["links"] if s["rel"] == "next"), None)
    import numpy as np
    from scene_geo import swiss

    y, x = np.mgrid[-2.05:2.06:0.015, -1.01:7.21:0.015]
    east, north = swiss(x, y)
    for cell in sorted(
        set(zip((east // 1000).astype(int).flat, (north // 1000).astype(int).flat))
    ):
        name, href = assets["%d-%d" % cell]
        jobs.append(("dem/" + name, lambda u=href: u))
    batch("Terrain", jobs)


def constants(run):
    names = [
        f"{axis}_constants_icon-ch1-eps.grib2" for axis in ("horizontal", "vertical")
    ]
    folder = run.strftime("%Y%m%d%H/")
    if all((root / folder / name).exists() for name in names):
        return
    response = requests.get(
        "https://data.geo.admin.ch/api/stac/v1/collections/ch.meteoschweiz.ogd-forecasting-icon-ch1",
        timeout=30,
    )
    response.raise_for_status()
    assets = response.json()["assets"]
    batch(
        "Constants",
        [(folder + name, lambda n=name: assets[n]["href"]) for name in names],
    )
