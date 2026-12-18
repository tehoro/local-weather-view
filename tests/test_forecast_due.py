from datetime import datetime, timezone
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))
from forecast_due import due


class DueTests(unittest.TestCase):
    def test_delayed_schedule(self):
        def read(model):
            return {"run": "2026121600", "profiles": ["2026121600"]}

        for h, m, feeds in [(14, 36, []), (14, 37, ["ch1"]), (15, 27, ["ch1", "iconz"]),
                            (18, 0, ["eu", "ch1", "iconz"]), (21, 47, ["eu", "ch1", "cams", "iconz"])]:
            self.assertEqual(due(datetime(2026, 12, 16, h, m, tzinfo=timezone.utc), read), feeds)

    def test_midnight_and_missing_profile(self):
        def read(model):
            if model == "eu":
                raise TimeoutError()
            return {"run": "2026121612"}

        self.assertEqual(due(datetime(2026, 12, 17, 1, tzinfo=timezone.utc), read), ["eu", "cams"])

    def test_joint_job_retries_when_only_australia_is_behind(self):
        def read(model):
            return {"run": "2026121600" if model == "iconau" else "2026121612",
                    "profiles": ["2026121612"]}
        self.assertEqual(due(datetime(2026,12,16,17,27,tzinfo=timezone.utc),read), ["iconz"])
