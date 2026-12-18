from pathlib import Path
import sys
import unittest
from tempfile import TemporaryDirectory
import numpy as np
from test_icon_eu import Sample

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))
import icon_nz as nz


class NewZealand(Sample):
    cycle = "2026121600"

    def read(self, h, field, level=None):
        if field == "CLAT":
            return np.array([-41.27, -41.23, -45.01], dtype="<f4")
        if field == "CLON":
            return np.array([174.8, 174.9, 168.6], dtype="<f4")
        return super().read(h, field, level)


class TestNZ(unittest.TestCase):
    def test_subset_and_interpolation(self):
        ix = nz.subset(np.array([-41, -50, -40, -39]), np.array([174, 175, 179, -170]))
        self.assertEqual(ix.tolist(), [0, 2])
        self.assertEqual(len(nz.TEMPS), 25)
        heights = np.arange(74, 0, -1, dtype=float) ** 2
        temp = {("T", i): 290 - 0.006 * heights[i-1] for i in nz.TEMPS}
        nz.interpolate(temp, heights)
        np.testing.assert_allclose([temp["T", i] for i in range(1, 75)], 290 - 0.006 * heights)
        self.assertEqual(nz.prefix("QC", 74), nz.dwd.prefix("QC", 120).replace("/icon-eu/", "/icon/"))

    def test_full_run(self):
        with TemporaryDirectory() as tmp:
            site = Path(tmp)
            nz.export(NewZealand(), site / NewZealand.cycle, site / "scratch", 36, area=nz.AREA)
            nz.validate(site, NewZealand.cycle, list(range(1, 37)), model="icon-nz", points=3)
            self.assertTrue((site / NewZealand.cycle / "36/174_-42.bin").exists())

    def test_shared_download_separate_regions(self):
        class Shared(NewZealand):
            def read(self, h, field, level=None):
                if field == "CLAT":
                    return np.array([-33.87, -41.23, -42.88], dtype="<f4")
                if field == "CLON":
                    return np.array([151.21, 174.9, 147.33], dtype="<f4")
                return super().read(h, field, level)

        with TemporaryDirectory() as tmp:
            site = Path(tmp)
            run = Shared.cycle
            nz.export(Shared(), site / run, site / "scratch", 36, area=nz.AREA)
            nz.split_regions(site / run, site / "au" / run)
            steps = list(range(1, 37))
            nz.validate(site, run, steps, model="icon-nz", points=1)
            nz.validate(site / "au", run, steps, model="icon-au", points=2)
            self.assertFalse((site / run / "136/150_-34.bin").exists())
            self.assertTrue((site / "au" / run / "136/150_-34.bin").exists())
            self.assertFalse((site / run / "36/150_-34.bin").exists())
            self.assertTrue((site / "au" / run / "36/150_-34.bin").exists())
