"""Offline tests for the CH1 publisher. Run with .venv/bin/python tests/test_ch1.py."""

import gzip
import json
from datetime import datetime, timezone
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
from types import SimpleNamespace
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))
import publish_ch1 as ch1
import forecast_host


class Publisher(unittest.TestCase):
    def setUp(self):
        cache = TemporaryDirectory()
        self.addCleanup(cache.cleanup)
        self.root = Path(cache.name)
        self.run = "2026121418"
        self.older = "2026121412"

    def test_pick(self):
        cycles = list(ch1.candidates(datetime(2026, 12, 15, 1, tzinfo=timezone.utc), 6))
        self.assertEqual(cycles, ["2026121500", self.run, self.older, "2026121406"])

    def test_archive(self):
        for name in (ch1.ARCHIVE, self.older, self.run):
            (self.root / name).mkdir()
        ch1.commit(self.root, self.older, 33)
        ch1.commit(self.root, self.run, 33)
        path = self.root / "latest.json"
        self.assertEqual(ch1.index(path)["previous"], self.older)
        with self.assertRaises(ValueError):
            ch1.commit(self.root, ch1.ARCHIVE, 33)
        self.assertEqual(ch1.index(path)["run"], self.run)
        ch1.prune(self.root, {self.run})
        self.assertTrue((self.root / ch1.ARCHIVE).is_dir())
        self.assertFalse((self.root / self.older).exists())

    @patch.object(ch1, "CELLS", 1)
    def test_one_tile(self):
        folder = self.root / self.run
        folder.mkdir()
        (folder / "manifest.json").write_text(
            json.dumps(dict(run=self.run, steps=[1], tiles=["8_46"]))
        )
        for prefix, n in [
            ("grid/", 171),
            ("series/", 10),
            ("wind/", 40),
            ("1/", 256),
            ("1/rain-", 80),
        ]:
            path = folder / (prefix + "8_46.bin")
            path.parent.mkdir(exist_ok=True)
            path.write_bytes(bytes(n) if prefix == "wind/" else gzip.compress(bytes(n)))
        # Published runs without a wind format keep float32 rows.
        ch1.validate(self.root, self.run, [1])
        wind = folder / "wind/8_46.bin"
        wind.write_bytes(bytes(20))
        with self.assertRaises(ValueError):
            ch1.validate(self.root, self.run, [1])
        # New runs store one row of ten 16-bit values per square.
        manifest = json.loads((folder / "manifest.json").read_text())
        (folder / "manifest.json").write_text(json.dumps({**manifest, "wind": "f16"}))
        ch1.validate(self.root, self.run, [1])
        wind.write_bytes(bytes(30))
        with self.assertRaises(ValueError):
            ch1.validate(self.root, self.run, [1])
        wind.write_bytes(bytes(20))
        path.write_bytes(gzip.compress(bytes(79)))
        with self.assertRaises(ValueError):
            ch1.validate(self.root, self.run, [1])

    def test_failed_build(self):
        site = self.root / "routine/site"
        site.mkdir(parents=True)
        ch1.commit(site, self.older, 33)
        args = SimpleNamespace(remote=None, sample_hours=None, run=self.run)
        with (
            patch.object(ch1, "ROOT", self.root),
            patch.object(ch1, "available", return_value=True),
            patch.object(ch1, "download"),
            patch.object(ch1, "build", side_effect=RuntimeError),
            patch.object(
                ch1.shutil, "disk_usage", return_value=SimpleNamespace(free=10**12)
            ),
        ):
            with self.assertRaises(RuntimeError):
                ch1.update(args)
        self.assertEqual(ch1.index(site / "latest.json")["run"], self.older)
        self.assertFalse((site / self.run).exists())

    def test_keep_current_previous_and_demo(self):
        pointer = dict(run=self.run, previous=self.older)
        remote = "test:bucket/ch1"
        retired = "2026121406"
        for run in (ch1.ARCHIVE, retired, self.older, self.run):
            record = dict(
                destination=remote + "/" + run, files=["grid/1_2.bin", "manifest.json"]
            )
            (self.root / (run + ".json")).write_text(json.dumps(record))
        deleted = []

        def fake(*args):
            if args[0] == "cat":
                return json.dumps(pointer)
            self.assertEqual(args[0], "delete")
            self.assertEqual(
                Path(args[-1]).read_text(), "grid/1_2.bin\nmanifest.json\n"
            )
            deleted.append(args[1])

        with self.assertRaises(RuntimeError):
            forecast_host.retire(
                lambda *args: "{}", remote, self.root, pointer, ch1.ARCHIVE
            )
        forecast_host.retire(fake, remote, self.root, pointer, ch1.ARCHIVE)
        self.assertEqual(deleted, [remote + "/" + retired])

    def test_upload_order(self):
        ch1.commit(self.root, self.run, 33)
        commands = []

        def fake(cmd, **kwargs):
            commands.append(cmd[1])
            return "" if cmd[1] != "cat" else (self.root / "upload.json").read_text()

        with (
            patch.object(ch1, "ROOT", self.root),
            patch.object(ch1, "validate"),
            patch.object(forecast_host.subprocess, "check_output", fake),
        ):
            ch1.publish(
                self.root,
                "test:bucket/ch1",
                model="ch1",
                root=self.root,
                validate=ch1.validate,
                end=33,
                archive=ch1.ARCHIVE,
            )
            ch1.publish(
                self.root,
                "test:bucket/ch1",
                model="ch1",
                root=self.root,
                validate=ch1.validate,
                end=33,
                archive=ch1.ARCHIVE,
            )
        self.assertEqual(commands, ["lsf", "copy", "check", "copyto", "cat"])


if __name__ == "__main__":
    unittest.main()
