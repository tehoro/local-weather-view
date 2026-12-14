"""One byte per model level in both viewers' forecast tile formats."""

import numpy as np


def encode_temperature(kelvin):
    # Code 0 is -75 C. Reserve 255 for missing or out-of-range samples.
    code = np.rint((kelvin - 273.15 + 75) * 2)
    return np.where((code >= 0) & (code < 255), code, 255).astype("u1")
