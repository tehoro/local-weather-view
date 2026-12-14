"""Export just the public weather fields of the first 30 to 54 complete hours of NZ WRF."""

import datetime as dt
import gzip
import json
from pathlib import Path
import sys
import netCDF4 as nc
import numpy as np
from wrf_snow import ground
from temperature import encode_temperature


def write(path, raw):
    path.write_bytes(gzip.compress(raw, compresslevel=3, mtime=0))


def encode(v):
    return np.rint(20 * np.log1p(1e4 * np.maximum(0, v))).clip(0, 255).astype("u1")


def pack_volume(raw, width, count):
    # Store differences of the low height bytes along each tile row.
    # Modulo 256 is reversible, including at the 255 -> 0 boundary.
    data = np.frombuffer(raw, "u1").copy()
    levels = data[: data.size // 6 * 5].reshape(-1, 245, count)[:, :49]
    rows = levels.reshape(-1, 49, count // width, width)
    rows[..., 1:] -= rows[..., :-1].copy()
    return gzip.compress(data.tobytes(), compresslevel=7, mtime=0)


def export(source, root, km, minutes, end, after=0):
    folder = root / str(km)
    folder.mkdir(parents=True, exist_ok=True)
    start = dt.datetime.strptime(source.name, "%Y%m%d%H")
    prefix = "wrfout_d02_" if km == 1 else "wrfout_d01_"
    files = {p.name: p for p in sorted(source.glob("segment-*/wrfout/" + prefix + "*"))}
    interval = 3
    size = 24
    steps = list(range(end * 60 // minutes + 1))
    first = after * 60 // minutes + 1 if after else 0
    for step in steps[first:]:
        t = start + dt.timedelta(minutes=step * minutes)
        with nc.Dataset(files[prefix + t.strftime("%Y-%m-%d_%H_%M_00")]) as f:
            f.set_auto_mask(False)

            def field(v):
                return f[v][0].astype("f")

            assert f.DX == km * 1000 and f["Times"][0].tobytes().decode() == t.strftime(
                "%Y-%m-%d_%H:%M:%S"
            )
            if step == first:
                lat, lon = field("XLAT"), field("XLONG")
                ny, nx = lat.shape
                write(
                    folder / "grid.bin",
                    np.stack([lat, lon, field("HGT")]).astype("<f4").tobytes(),
                )
                tiles = {
                    f"{x}_{y}": (slice(y, y + size), slice(x, x + size))
                    for y in range(0, ny, size)
                    for x in range(0, nx, size)
                }
                series = {key: bytearray() for key in tiles}
                c, s = field("COSALPHA"), field("SINALPHA")
            if step == first or step % interval == 0:
                chunks = {key: bytearray() for key in tiles}
                temperatures = {key: bytearray() for key in tiles}

            def rotate(u, v):
                return [u * c - v * s, v * c + u * s]

            z = (field("PH") + field("PHB")) / 9.81
            z = (z[1:] + z[:-1]) * 0.5
            assert len(z) == 49 and np.all(np.diff(z, axis=0) > 0) and z.max() < 32767
            pr = field("P") + field("PB")
            kelvin = (field("T") + 300) * (pr / 100000) ** (287.0 / 1004.5)
            temperature = encode_temperature(kelvin)
            rho = 1000 * pr / (287 * kelvin)
            cloud = encode(rho * (field("QCLOUD") + 0.23 * field("QICE")))
            snow = encode(rho * (field("QSNOW") + field("QGRAUP")))
            rain = encode(rho * field("QRAIN"))
            total = field("RAINNC") + field("RAINC")
            solid = field("SNOWNC") + field("GRAUPELNC")
            if not step:
                prev, ice = total, solid
            elif step == first:
                before = t - dt.timedelta(minutes=minutes)
                with nc.Dataset(
                    files[prefix + before.strftime("%Y-%m-%d_%H_%M_00")]
                ) as last:
                    last.set_auto_mask(False)

                    def accumulation(a, b):
                        return last[a][0].astype("f") + last[b][0].astype("f")

                    prev = accumulation("RAINNC", "RAINC")
                    ice = accumulation("SNOWNC", "GRAUPELNC")
            assert (total - prev).min() > -0.01 and (solid - ice).min() > -0.01
            rate = np.maximum(0, solid - ice) * 60 / minutes
            liquid = np.maximum(0, total - prev - solid + ice) * 60 / minutes
            planes = ground(f)
            layers = [10, 20, 30]
            u, v = field("U")[layers], field("V")[layers]
            east, north = rotate(
                (u[:, :, 1:] + u[:, :, :-1]) * 0.5, (v[:, 1:] + v[:, :-1]) * 0.5
            )
            surface = np.stack(
                [
                    field("T2") - 273.15,
                    *rotate(field("U10"), field("V10")),
                    liquid,
                    rate,
                    field("SNOWH") * 100,
                    *planes[:3],
                    ice,
                    solid,
                    *[w for pair in zip(east, north) for w in pair],
                    *(z[layers] / 1000),
                ]
            ).astype("<f2")
            assert np.isfinite(surface).all()
            prev, ice = total, solid
            # Store height bytes in separate planes to improve compression.
            h = np.rint(z).astype("<u2")
            volume = np.concatenate(
                [h.astype("u1"), (h >> 8).astype("u1"), cloud, snow, rain]
            )
            for key, (j, i) in tiles.items():
                chunks[key].extend(volume[:, j, i].tobytes())
                temperatures[key].extend(temperature[:, j, i].tobytes())
                series[key].extend(surface[:, j, i].tobytes())
                if step % interval == interval - 1 or step == steps[-1]:
                    # Keep all old frame offsets valid for cached viewers.
                    chunks[key].extend(temperatures[key])
                    (folder / f"{step // interval}-{key}.bin").write_bytes(
                        pack_volume(chunks[key], lat[j, i].shape[1], lat[j, i].size)
                    )
            if step == first or step % interval == 0:
                print(km, step, t, flush=True)
    for key, data in series.items():
        write(folder / f"s-{key}.bin", data)
    (folder / "manifest.json").write_text(
        json.dumps(
            dict(
                run=source.name,
                km=km,
                minutes=minutes,
                nx=nx,
                ny=ny,
                size=size,
                interval=interval,
                temperature=True,
                deltaHeight=True,
                steps=steps,
            )
        )
    )


def horizon(source):
    """Largest complete whole hour on both domains, or zero before T+30."""
    start = dt.datetime.strptime(source.name, "%Y%m%d%H")
    complete = (source / "complete.json").is_file()
    end = 54
    for domain in ("01", "02"):
        files = {
            p.name: p
            for p in sorted(source.glob(f"segment-*/wrfout/wrfout_d{domain}_*"))
        }
        # Require the following output as a write barrier during a live run.
        for offset in range(0, end * 60 + (10 if complete else 20), 10):
            t = start + dt.timedelta(minutes=offset)
            frame = files.get(f"wrfout_d{domain}_{t:%Y-%m-%d_%H_%M_00}")
            if not frame or not frame.stat().st_size:
                end = (offset - (10 if complete else 20)) // 60
                break
        if end < 30:
            return 0
    return end


if __name__ == "__main__":
    source, root = map(Path, sys.argv[1:3])
    available = horizon(source)
    end, after = map(int, sys.argv[3:]) if len(sys.argv) > 3 else (available, 0)
    if not (30 <= end <= available and (after == 0 or 30 <= after < end)):
        raise SystemExit("Invalid or incomplete WRF forecast window")
    for km, minutes in [(1, 20), (5, 20)]:
        export(source, root / source.name, km, minutes, end, after)
