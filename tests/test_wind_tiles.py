from pathlib import Path
import sys
import unittest

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))
import wind_tiles


def sample(hours, n=40, seed=3):
    rng = np.random.default_rng(seed)
    rows = np.empty((n, wind_tiles.columns(hours)))
    rows[:, 0] = rng.choice(400, n, replace=False)
    rows[:, 1:4] = np.sort(rng.uniform(0.2, 12.5, (n, 3)), axis=1)[:, ::-1]
    rows[:, 4:] = rng.normal(0, 15, (n, 6 * hours))
    rows[0, 4:10] = [63.9, -63.9, 0.004, -0.004, 0, 31.99]
    return rows


class WindTiles(unittest.TestCase):
    def test_float32_rows_of_published_runs(self):
        rows = sample(33).astype("<f4")
        out = wind_tiles.decode(rows.tobytes(), 33, None)
        np.testing.assert_array_equal(out, rows)

    def test_f16_round_trip(self):
        rows = sample(33)
        raw = wind_tiles.encode(rows)
        self.assertEqual(len(raw), rows.size * 2)
        self.assertEqual(len(raw) * 2, rows.astype("<f4").nbytes)
        out = wind_tiles.decode(raw, 33, "f16")
        np.testing.assert_array_equal(out[:, 0], rows[:, 0])
        self.assertLessEqual(np.abs(out[:, 1:4] - rows[:, 1:4]).max() * 1000, 0.5)
        self.assertLess(np.abs(out[:, 4:] - rows[:, 4:]).max(), 0.016)
        # Typical cloud-level winds are within a centimetre per second.
        typical = np.abs(rows[:, 4:]) < 16
        self.assertLess(np.abs(out[:, 4:] - rows[:, 4:])[typical].max(), 0.008)

    def test_rejects_truncated_or_unknown(self):
        raw = wind_tiles.encode(sample(2))
        for bad in (b"", raw[:-2]):
            with self.assertRaises(ValueError):
                wind_tiles.decode(bad, 2, "f16")
        with self.assertRaises(ValueError):
            wind_tiles.decode(raw, 2, "f8")
        rows = sample(2)
        rows[1, 4] = np.nan
        with self.assertRaises(ValueError):
            wind_tiles.encode(rows)


if __name__ == "__main__":
    unittest.main()
