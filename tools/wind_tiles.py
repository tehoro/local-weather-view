"""Cloud-wind tile rows, shared by the ICON-CH1 and ICON-EU publishers.

Each occupied tenth-degree square is one row: its cell index, three layer
heights and hourly U/V pairs for those layers, [cell, h1, h2, h3, u1, v1, ...].

Runs whose manifest has no "wind" entry store rows as little-endian float32,
heights in km and winds in m/s. New runs set "wind": "f16" and store every
value in 16 bits: the cell as uint16, heights as uint16 metres (within 0.5 m)
and winds as float16 (within 0.016 m/s below 64 m/s). Rows are half the size.
"""

import numpy as np

FORMAT = "f16"


def columns(hours):
    return 4 + 6 * hours


def encode(rows):
    """Pack float rows [cell, heights in km, winds in m/s] as the f16 format."""

    rows = np.asarray(rows, dtype="f8")
    cell, heights, winds = rows[:, 0], rows[:, 1:4] * 1000, rows[:, 4:]
    if (
        not np.isfinite(rows).all()
        or (cell != np.rint(cell)).any()
        or cell.min() < 0
        or cell.max() > 65535
        or heights.min() < 0
        or heights.max() > 65535
        or np.abs(winds).max() >= 1000
    ):
        raise ValueError("Wind row out of range")
    out = np.empty(rows.shape, dtype="<u2")
    out[:, 0] = cell
    out[:, 1:4] = np.rint(heights)
    out[:, 4:] = winds.astype("<f2").view("<u2")
    return out.tobytes()


def decode(raw, hours, fmt=None):
    """Rows in the float32 layout of old runs, whatever the stored format."""

    if fmt not in (None, FORMAT):
        raise ValueError("Unknown wind format " + str(fmt))
    width = (2 if fmt else 4) * columns(hours)
    if not raw or len(raw) % width:
        raise ValueError("Incomplete wind rows")
    if fmt is None:
        return np.frombuffer(raw, dtype="<f4").reshape(-1, columns(hours)).copy()
    packed = np.frombuffer(raw, dtype="<u2").reshape(-1, columns(hours))
    rows = packed.astype("f4")
    rows[:, 1:4] /= 1000
    rows[:, 4:] = packed[:, 4:].view("<f2")
    return rows

