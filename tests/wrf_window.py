"""Run with the WRF Python environment via python tests/wrf_window.py."""

import datetime as dt
from pathlib import Path
import sys
import tempfile
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))
from export_wrf import horizon


class WindowTest(unittest.TestCase):
    def test_both_grids_contiguous_and_closed(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp) / "2026121306"
            folder = root / "segment-78" / "wrfout"
            folder.mkdir(parents=True)

            def frame(grid, offset):
                t = dt.datetime(2026, 12, 13, 6) + dt.timedelta(minutes=offset)
                return folder / f"wrfout_d0{grid}_{t:%Y-%m-%d_%H_%M_00}"

            for grid in (1, 2):
                for i in range(0, 3310 if grid == 1 else 1810, 10):
                    frame(grid, i).write_bytes(b"x")
            self.assertEqual(horizon(root), 0)
            frame(2, 1810).write_bytes(b"x")
            self.assertEqual(horizon(root), 30)
            for i in range(1820, 3310, 10):
                frame(2, i).write_bytes(b"x")
            self.assertEqual(horizon(root), 54)
            frame(1, 1870).write_bytes(b"")
            self.assertEqual(horizon(root), 30)
            (root / "complete.json").touch()
            self.assertEqual(horizon(root), 31)
            frame(2, 900).unlink()
            self.assertEqual(horizon(root), 0)


if __name__ == "__main__":
    unittest.main()
