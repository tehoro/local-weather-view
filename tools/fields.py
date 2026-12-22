"""Upload packed, checksummed viewer tiles and switch latest only on completion."""

import fcntl
import hashlib
import json
import os
import re
import threading
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import requests
from requests.adapters import HTTPAdapter
from urllib3.util.retry import Retry

BASE = "https://lwv-fields.neilgordon.workers.dev/"
CACHE = Path(__file__).resolve().parents[1] / ".cache"
# Fixed demonstration cycle. Its CH1 and CAMS packs are never expired.
ARCHIVE = "2026121300"
thread = threading.local()


def send(key, data=None):
    if not hasattr(thread, "client"):
        thread.client = requests.Session()
        thread.client.mount(
            "https://",
            HTTPAdapter(
                max_retries=Retry(
                    total=5,
                    backoff_factor=2,
                    status_forcelist=[429, 500, 502, 503, 504],
                )
            ),
        )
    headers = {}
    method = "GET"
    if data is not None:
        headers["Authorization"] = "Bearer " + (
            os.environ.get("LWV_FIELDS_KEY")
            or (Path.home() / ".config/local-weather-view/fields").read_text().strip()
        )
        method = "DELETE" if data is False else "PUT"
        if method == "PUT":
            headers["X-Checksum"] = hashlib.sha256(data).hexdigest()
    r = thread.client.request(
        method,
        BASE + key,
        headers=headers,
        data=data if method == "PUT" else None,
        timeout=180,
        allow_redirects=False,
    )
    if method == "GET" and r.status_code == 404:
        return None
    if r.status_code != 200:
        raise RuntimeError(key, r.status_code, r.text[:120])
    if method == "PUT" and int(r.text) != len(data):
        raise ValueError(key)
    return r.content


def pack(paths):
    index = {}
    result = bytearray(8192)
    for path in sorted(paths):
        data = path.read_bytes()
        index[path.name] = [len(result), len(data)]
        result.extend(data)
    meta = json.dumps(index).encode()
    if len(meta) > 8192:
        raise ValueError("Oversized index")
    result[:8192] = meta.ljust(8192)
    return bytes(result)


def write_pointer(pointer, state):
    send(pointer, json.dumps(state).encode())
    if json.loads(send(pointer)) != state:
        raise RuntimeError("Index verification failed")


def publish(model, folder, state):
    run = folder.name
    if not re.fullmatch(r"\d{10}", run) or state["run"] != run:
        raise ValueError(run)
    prefix = model + "/" + run + "/"
    pointer = model + "/latest.json"
    receipts = CACHE / model / "remote"
    receipts.mkdir(exist_ok=True, parents=True)
    current = json.loads(send(pointer) or "{}")
    history = current.get("runs", [])
    if run in history:
        return
    bundles = {}
    for path in folder.glob("*/*.bin"):
        x = int(path.stem.removeprefix("rain-").split("_")[0])
        bundles.setdefault(
            prefix
            + path.parent.name
            + "/"
            + str(abs(x) // (2 if model in ("eu", "iconz", "iconau") else 1) % 8)
            + ".pack",
            [],
        ).append(path)
    if not bundles:
        raise ValueError("Empty field set")

    def upload(key):
        paths = bundles[key]
        send(key, pack(paths))
        test = paths[0]
        if send(prefix + test.parent.name + "/" + test.name) != test.read_bytes():
            raise ValueError(key)
        return key

    print("Publishing", prefix, len(bundles), flush=True)
    with ThreadPoolExecutor(6) as pool:
        for i, _ in enumerate(pool.map(upload, sorted(bundles))):
            if i % 40 == 0:
                print("Verified", i + 1, flush=True)
        if model in ("eu", "iconz", "iconau"):
            send(prefix + "area.json", (folder / "area.json").read_bytes())
        key = prefix + "manifest.json"
        send(key, (folder / "manifest.json").read_bytes())
        (receipts / run).write_text(json.dumps([*bundles, key]))
        runs = sorted(set(history + [run]), reverse=True)
        if model in ("ch1", "eu", "iconz", "iconau"):
            runs = runs[:2]
        else:
            runs = [r for r in runs if r == ARCHIVE or r in runs[:10]]
        if runs[0] != run:
            state = current
        # Runs leave the index before their files are deleted. Keep them in
        # "expired" until deletion succeeds, so a failure is retried by the
        # next publish instead of orphaning the packs on hosted runners.
        expired = sorted(
            (set(history) | set(current.get("expired", []))) - set(runs) - {ARCHIVE}
        )
        state = {
            **state,
            "runs": runs,
            "previous": runs[1] if len(runs) > 1 else None,
            "expired": expired,
        }
        write_pointer(pointer, state)
        # Hosted runners start without local receipts. Reconstruct the old
        # cycle's complete key set from the fixed pack layout.
        for gone in expired:
            if not re.fullmatch(r"\d{10}", gone):
                raise ValueError(gone)
            old = f"{model}/{gone}/"
            # Use the expired run's own steps while its manifest remains.
            listed = send(old + "manifest.json")
            steps = json.loads(listed).get("steps") if listed else None
            dirs = (
                ["tiles", "2"]
                if model == "cams"
                else ["grid", "wind", "series",
                      *(steps or range(1, max(state["hours"], 60) + 1))]
            )
            keys = [old + f"{d}/{i}.pack" for d in dirs for i in range(8)]
            keys.append(old + "manifest.json")
            if model in ("eu", "iconz", "iconau"):
                keys.append(old + "area.json")
                keys.extend(old + f"200/{i}.pack" for i in range(8))
                if gone == "2026121800" or (listed and json.loads(listed).get("cloudDiagnostics")):
                    keys.extend(old + f"{100+h}/{i}.pack" for h in (steps or range(1, 37)) for i in range(8))
            (receipts / gone).write_text(json.dumps(keys))
        for receipt in receipts.glob("[0-9]" * 10):
            if receipt.name in runs or receipt.name == ARCHIVE:
                continue
            files = json.loads(receipt.read_text())
            if any(not k.startswith(model + "/" + receipt.name + "/") for k in files):
                raise ValueError("Unexpected key")
            list(pool.map(lambda k: send(k, False), files))
            receipt.unlink()
        if expired:
            state = {**state, "expired": []}
            write_pointer(pointer, state)
    print("Published", state, flush=True)


def swiss():
    from publish_ch1 import validate

    site = CACHE / "ch1/routine/site"
    state = json.loads((site / "latest.json").read_text())
    if state["hours"] != 33:
        raise ValueError(state)
    run = state["run"]
    if run <= json.loads(send("ch1/latest.json") or "{}").get("run", ""):
        return
    validate(site, run, list(range(1, 34)))
    publish("ch1", site / run, state)


if __name__ == "__main__":
    with (CACHE / "ch1/upload.lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        swiss()
