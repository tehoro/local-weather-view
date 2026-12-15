"""Verify CAMS input and tile layout using local GRIB fixtures."""

import gzip
import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import eccodes as ec
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))
import cams
import fields


class Aerosols(unittest.TestCase):
    def test_profile_msl(self):
        ground = np.array([[0.0, 2.0]])
        surface = np.array([[0.15, 0.05]])
        heights = np.array([[[1.0, 1.0]], [[3.0, 3.0]], [[5.0, 5.0]]])
        ext = np.array([[[0.1, 9.0]], [[0.01, 0.01]], [[0.08, 0.08]]])
        layers = cams.height_grid(ground, surface, heights, ext)
        # The 1 km level is underground only in the second column.
        np.testing.assert_allclose(layers[2], [[0.1, 0.05]])
        np.testing.assert_allclose(layers[5], [[0.0325, 0.03]])
        np.testing.assert_allclose(layers[6], [[0.01, 0.01]])
        np.testing.assert_allclose(layers[10], [[0.08, 0.08]])

    def test_grid(self):
        run = "2026121412"
        with (
            tempfile.TemporaryDirectory() as tmp,
            patch.object(cams, "ROOT", Path(tmp)),
        ):
            for kind, ids in [("aod", [210221, 210207, 210224]), ("ext", [215181])]:
                with (Path(tmp) / (run + kind + ".grib")).open("wb") as f:
                    for param in ids:
                        g = ec.codes_grib_new_from_samples("regular_ll_sfc_grib2")
                        for k, v in dict(
                            centre="ecmf",
                            paramId=param,
                            Ni=900,
                            Nj=451,
                            dataDate=20261214,
                            dataTime=1200,
                            longitudeOfFirstGridPointInDegrees=0,
                        ).items():
                            ec.codes_set(g, k, v)
                        if kind == "ext":
                            ec.codes_set(g, "typeOfLevel", "hybrid")
                            ec.codes_set(g, "level", 137)
                        ec.codes_set_values(
                            g,
                            np.full(
                                900 * 451,
                                {
                                    210221: 0.3,
                                    210207: 0.2,
                                    210224: 0.1,
                                    215181: 0.00012,
                                }[param],
                            ),
                        )
                        for hour in range(0, 61, 3):
                            ec.codes_set(g, "step", hour)
                            ec.codes_write(g, f)
                        ec.codes_release(g)
            data = cams.decode(run)
            data[:, 0, 0, 0] = 999
            cams.tiles(data, Path(tmp))
            block = Path(tmp) / "tiles/35_0.bin"
            packed = fields.pack([block])
            start, length = json.loads(packed[:8192])[block.name]
            decoded = np.frombuffer(
                gzip.decompress(packed[start : start + length]), "<u2"
            ).reshape(21, 26, 26, 4)
            self.assertEqual(decoded[0, 0, -1, 0], 999)
            np.testing.assert_allclose(
                np.expm1(decoded[20, 25, 24] / 8192), [0.1, 0.2, 0.3, 0.12], atol=0.0001
            )


if __name__ == "__main__":
    unittest.main()
