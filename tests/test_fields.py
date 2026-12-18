"""Check that expired forecast runs are never orphaned in R2."""

import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))
import fields


class Store:
    """In-memory stand-in for the Worker, with optional failing deletes."""

    def __init__(self):
        self.objects = {}
        self.fail_deletes = False

    def send(self, key, data=None):
        if data is None:
            if key in self.objects:
                return self.objects[key]
            # Tiles are read back from their pack, as the Worker does.
            directory, name = key.rsplit("/", 1)
            for pack_key, pack in self.objects.items():
                if pack_key.startswith(directory + "/") and pack_key.endswith(".pack"):
                    index = json.loads(pack[:8192])
                    if name in index:
                        start, length = index[name]
                        return pack[start : start + length]
            return None
        if data is False:
            if self.fail_deletes:
                raise RuntimeError(key, 503)
            self.objects.pop(key, None)
            return b"ok"
        self.objects[key] = data
        return str(len(data)).encode()


def forecast(root, run):
    folder = root / run
    for step in ("grid", "1", "2"):
        (folder / step).mkdir(parents=True)
        (folder / step / "7_46.bin").write_bytes(run.encode() + step.encode())
    (folder / "manifest.json").write_text(json.dumps({"run": run, "steps": [1, 2]}))
    return folder


class Expiry(unittest.TestCase):
    def test_failed_deletion_is_retried_by_the_next_publish(self):
        store = Store()
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            with patch.object(fields, "send", store.send), patch.object(
                fields, "CACHE", root / "cache"
            ):
                runs = ["2026121500", "2026121512", "2026121600", "2026121612"]
                for run in runs[:2]:
                    fields.publish("ch1", forecast(root, run), {"run": run, "hours": 2})
                # The third run expires the first, but its deletion fails.
                store.fail_deletes = True
                with self.assertRaises(RuntimeError):
                    fields.publish("ch1", forecast(root, runs[2]), {"run": runs[2], "hours": 2})
                index = json.loads(store.objects["ch1/latest.json"])
                self.assertEqual(index["runs"], [runs[2], runs[1]])
                self.assertEqual(index["expired"], [runs[0]])
                # A new hosted runner starts without local receipts.
                for receipt in (root / "cache/ch1/remote").iterdir():
                    receipt.unlink()
                store.fail_deletes = False
                fields.publish("ch1", forecast(root, runs[3]), {"run": runs[3], "hours": 2})
                index = json.loads(store.objects["ch1/latest.json"])
                self.assertEqual(index["expired"], [])
                for gone in runs[:2]:
                    self.assertFalse(
                        [k for k in store.objects if k.startswith("ch1/" + gone + "/")]
                    )
                self.assertTrue(store.objects["ch1/" + runs[3] + "/manifest.json"])

    def test_archive_is_never_expired(self):
        store = Store()
        store.objects["ch1/latest.json"] = json.dumps(
            {"run": "2026121512", "runs": ["2026121512", fields.ARCHIVE]}
        ).encode()
        store.objects["ch1/" + fields.ARCHIVE + "/manifest.json"] = b"{}"
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            with patch.object(fields, "send", store.send), patch.object(
                fields, "CACHE", root / "cache"
            ):
                fields.publish("ch1", forecast(root, "2026121600"), {"run": "2026121600", "hours": 2})
        self.assertIn("ch1/" + fields.ARCHIVE + "/manifest.json", store.objects)


    def test_australia_retains_two_cycles_and_removes_old_area(self):
        store = Store()
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            with patch.object(fields, "send", store.send), patch.object(fields, "CACHE", root / "cache"):
                for run in ["2026121500","2026121512","2026121600"]:
                    folder = forecast(root,run)
                    (folder/"area.json").write_bytes(b"[]")
                    fields.publish("iconau",folder,{"run":run,"hours":2})
                self.assertEqual(json.loads(store.objects["iconau/latest.json"])["runs"],
                                 ["2026121600","2026121512"])
                self.assertFalse(any(k.startswith("iconau/2026121500/") for k in store.objects))
                self.assertIn("iconau/2026121600/grid/3.pack", store.objects)


if __name__ == "__main__":
    unittest.main()
