"""Offline ICON-EU tests for acquisition, packing and atomic publication."""

from pathlib import Path
import gzip
import json
import sys
import unittest
from tempfile import TemporaryDirectory
from types import SimpleNamespace
from unittest.mock import patch

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))
import export_icon_eu as pack
import icon_eu_source as dwd
import publish_icon_eu as runner
import wind_tiles


class Sample:
    cycle = "2026121418"

    def download(self, h):
        pass

    def read(self, h, field, level=None):
        values = {
            "CLAT": [53.21, 53.24, 53.22],
            "CLON": [-6.29, -6.27, -5.99],
            "FR_LAND": [1, 0, 1],
        }
        if field in values:
            return np.array(values[field], dtype="<f4")
        if field == "HHL":
            return np.full(3, 300 * (75 - level), dtype="<f4")
        data = {
            "QC": 1e-4,
            "QI": 2e-4,
            "CLCL": 40, "CLCM": 30, "CLCH": 20, "CLC": level,
            "HBAS_CON": 1250, "HTOP_CON": 11500,
            "TQR": h * .125,
            "TQC": .1, "TQI": .05, "TQC_DIA": .2, "TQI_DIA": .08,
            "T": 273.15,
            "U": h,
            "V": -h,
            "T_2M": 277.15,
            "U_10M": 3,
            "V_10M": 4,
            "H_SNOW": 0.04,
            "W_SNOW": 2,
            "SNOW_GSP": h,
            "SNOW_CON": 0.125 * h,
            "RAIN_GSP": h * 2,
            "RAIN_CON": 0.25 * h,
        }
        return np.full(3, data[field], dtype="<f4")


class EU(unittest.TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)

    def test_discovery(self):
        def listing(path):
            if path.endswith("/r/"):
                return b'href="2026-12-14T18%3A00/" href="2026-12-14T12%3A00/" href="2026-12-15T00%3A00/"'
            if "15T00" in path and "/QI/" in path:
                return b"PT001H00M.grib2"
            return b"PT001H00M.grib2 PT002H00M.grib2"

        with patch.object(dwd, "fetch", listing):
            self.assertEqual(dwd.latest(2, 6), "2026121418")
            self.assertEqual(dwd.latest(2, 12), "2026121412")
        self.assertEqual(len(list(dwd.jobs(1))), 255)
        self.assertEqual(len(set(dwd.jobs(1))), 255)
        self.assertEqual(len(list(dwd.jobs(0))), 78)

    @patch.object(pack, "N", 3)
    @patch.object(pack, "outline", lambda *_: [[53, -8], [53, -5], [54, -5], [53, -8]])
    def test_two_steps(self):
        run = Sample.cycle
        output = self.root / run
        pack.export(Sample(), output, self.root / "tmp", 2)
        pack.validate(self.root, run, [1, 2])
        name = "-8_52.bin"
        series = np.frombuffer(
            gzip.decompress((output / "series" / name).read_bytes()), "<f2"
        )
        np.testing.assert_allclose(
            series.reshape(2, 5, 2)[1, :, 0], [4, 3, 4, 2.25, 1.125]
        )
        manifest = json.loads((output / "manifest.json").read_text())
        self.assertEqual(manifest["wind"], "f16")
        self.assertEqual(manifest["cloudDiagnostics"], 1)
        self.assertEqual(manifest["rainColumns"], 1)
        rain = np.frombuffer(gzip.decompress((output / "200" / name).read_bytes()), "<f2")
        np.testing.assert_allclose(rain.reshape(2, 3, 2)[:, :, 0], [[.125, 2, .25], [.25, 2, .25]])
        for hour in ("101", "102"):
            payload = gzip.decompress((output / hour / name).read_bytes())
            self.assertEqual(len(payload), 64)
            self.assertEqual(list(payload[:26:2]), [40, 30, 20, *dwd.CLOUD_LEVELS])
            self.assertEqual(list(np.frombuffer(payload, "<i2", 4, 26)), [250, 250, 2300, 2300])
            self.assertEqual(payload[40], round(25 * np.log1p(250)))
        raw = (output / "wind" / name).read_bytes()
        self.assertEqual(len(raw), 2 * 16)
        winds = wind_tiles.decode(raw, 2, manifest["wind"])
        self.assertEqual(winds.shape, (1, 16))
        self.assertEqual(winds[0, 0], 257)
        np.testing.assert_allclose(winds[0, 4:], [1, -1] * 3 + [2, -2] * 3)
        tile = output / "2" / name
        data = np.frombuffer(gzip.decompress(tile.read_bytes()), "u1")
        self.assertTrue(np.all(data[32:180] > 0))
        self.assertTrue(np.all(data[180:328] == 0))
        self.assertTrue(np.all(data[328:] == 150))
        tile.write_bytes(gzip.compress(b"bad"))
        with self.assertRaises(ValueError):
            pack.validate(self.root, run, [1, 2])

    @patch.object(runner, "export", side_effect=ValueError("bad data"))
    def test_failed_cycle(self, _):
        site = self.root / "smoke-2/site"
        site.mkdir(parents=True)
        runner.commit(site, "2026121412", 2)
        args = SimpleNamespace(remote=None, run=Sample.cycle, sample_hours=2)
        with patch.object(runner, "ROOT", self.root), patch.object(
            runner.shutil, "disk_usage", return_value=SimpleNamespace(free=20e9)
        ):
            with self.assertRaisesRegex(ValueError, "bad data"):
                runner.update(args)
            self.assertEqual(runner.index(site / "latest.json")["run"], "2026121412")
            args.remote = "store:bucket/eu"
            with self.assertRaisesRegex(ValueError, "sample"):
                runner.update(args)


if __name__ == "__main__":
    unittest.main()
