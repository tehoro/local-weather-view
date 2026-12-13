"""Measure a bounded range request against an independent full-file ecCodes decode."""

import argparse
from pathlib import Path
from time import monotonic
from datetime import datetime, timedelta, timezone

import eccodes as ec
import numpy as np
import requests

collection = "ch.meteoschweiz.ogd-forecasting-icon-ch1"


def messages(path):
    with path.open("rb") as f:
        while h := ec.codes_grib_new_from_file(f):
            try:
                yield h
            finally:
                ec.codes_release(h)


def cells(path, lat, lon):
    coords = {}
    for h in messages(path):
        name = ec.codes_get(h, "shortName")
        if name in ("tlat", "tlon"):
            coords[name] = ec.codes_get_values(h)
    dx = (coords["tlon"] - lon) * 111.32 * np.cos(np.deg2rad(lat))
    dy = (coords["tlat"] - lat) * 111.2
    idx = np.flatnonzero((np.abs(dx) < 36) & (np.abs(dy) < 36))
    if not len(idx):
        raise ValueError("No grid coverage")
    return idx


def url_for(var, run, valid):
    body = {
        "collections": [collection],
        "limit": 100,
        "forecast:variable": var,
        "forecast:reference_datetime": run,
        "forecast:perturbed": False,
    }
    r = requests.post(
        "https://data.geo.admin.ch/api/stac/v1/search", json=body, timeout=20
    )
    r.raise_for_status()
    for x in r.json()["features"]:
        if x["properties"]["datetime"] == valid:
            return next(iter(x["assets"].values()))["href"]
    raise ValueError("No matching asset in rolling catalogue")


def probe(path, idx, level, live):
    results = []
    for h in messages(path):
        g = lambda k: ec.codes_get(h, k)
        if level and g("level") != level:
            continue
        if (
            g("packingType") != "grid_simple"
            or g("bitmapPresent")
            or g("bitsPerValue") not in (0, 16)
        ):
            raise ValueError("Unsupported layout")
        if not g("bitsPerValue"):
            continue
        expected = ec.codes_get_values(h)[idx]
        start = (
            ec.codes_get_message_offset(h) + g("offsetSection7") + 5 + 2 * int(idx[0])
        )
        end = start + int(2 * np.ptp(idx)) + 1
        if live:
            run = datetime.strptime(
                f"{g('dataDate')}{g('dataTime'):04}", "%Y%m%d%H%M"
            ).replace(tzinfo=timezone.utc)
            stamp = "%Y-%m-%dT%H:%M:%SZ"
            url = url_for(
                path.name[:2],
                run.strftime(stamp),
                (run + timedelta(hours=g("endStep"))).strftime(stamp),
            )
            then = monotonic()
            with requests.get(
                url, headers={"Range": f"bytes={start}-{end}"}, timeout=25, stream=True
            ) as response:
                if (
                    response.status_code != 206
                    or response.headers.get("Content-Range")
                    != f"bytes {start}-{end}/{path.stat().st_size}"
                ):
                    raise ValueError("Range unavailable or size mismatch")
                raw = response.raw.read(end - start + 2)
            print("Range response in", round(monotonic() - then, 2), "seconds")
        else:
            with path.open("rb") as f:
                f.seek(start)
                raw = f.read(end - start + 1)
        if len(raw) != end - start + 1:
            raise ValueError("Unexpected byte count")
        values = np.frombuffer(raw, dtype=">u2")[idx - idx[0]].astype(float)
        actual = (
            values * 2.0 ** g("binaryScaleFactor") + g("referenceValue")
        ) * 10.0 ** (-g("decimalScaleFactor"))
        np.testing.assert_array_equal(actual, expected)
        results.append(len(raw))
    if not results:
        raise ValueError("No matching nonconstant messages")
    print(
        path.name,
        len(results),
        "ranges",
        sum(results),
        "bytes verified at",
        len(idx),
        "cells per level",
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path)
    parser.add_argument("--lat", type=float, default=46.624)
    parser.add_argument("--lon", type=float, default=8.041)
    parser.add_argument("--step", type=int, default=7)
    parser.add_argument("--level", type=int)
    parser.add_argument(
        "--live",
        action="store_true",
        help="check one level per field against the rolling catalogue",
    )
    args = parser.parse_args()
    if args.live and not args.level:
        parser.error("choose a single --level for live requests")
    idx = cells(next(args.directory.glob("horizontal*grib2")), args.lat, args.lon)
    for v in ["QC", "QI", "QS"]:
        probe(args.directory / f"{v}{args.step:02}.grb", idx, args.level, args.live)
