"""Shared immutable ICON cycle metadata, optional upload and dormant scheduling."""

import json
import hashlib
from datetime import datetime, timezone
import re
import sys
import subprocess
import plistlib


def cycle_time(run):
    if not re.fullmatch(r"[0-9]{10}", run):
        raise ValueError("Cycle must be YYYYMMDDHH in UTC")
    return datetime.strptime(run, "%Y%m%d%H").replace(tzinfo=timezone.utc)


def index(path):
    if not path.exists():
        return {}
    state = json.loads(path.read_text())
    for k in ("run", "previous"):
        if state.get(k):
            cycle_time(state[k])
    return state


def commit(site, run, hours, archive="0000000000"):
    cycle_time(run)
    path = site / "latest.json"
    current = index(path)
    if run <= current.get("run", archive):
        raise ValueError("Refusing to replace an equal or newer cycle")
    value = dict(run=run, previous=current.get("run"), hours=hours, minutes=60)
    temporary = site / ".latest.tmp"
    temporary.write_text(json.dumps(value) + "\n")
    temporary.replace(path)


def retire(call, remote, receipts, pointer, archive):
    """Only remove recorded object names from older verified uploads."""
    previous = pointer.get("previous")
    if not previous:
        return
    cycle_time(previous)
    if previous >= pointer["run"]:
        raise ValueError("Invalid remote sequence")
    for record in receipts.glob("*.json"):
        expired = record.stem
        cycle_time(expired)
        if not archive < expired < previous:
            continue
        data = json.loads(record.read_text())
        destination = remote + "/" + expired
        if data["destination"] != destination:
            raise ValueError("Receipt destination mismatch")
        names = data["files"]
        if not names or any(
            not re.fullmatch(r"[a-zA-Z0-9_.-]+(?:/[a-zA-Z0-9_.-]+)*", name)
            or ".." in name
            for name in names
        ):
            raise ValueError("Unsafe receipt")
        if json.loads(call("cat", remote + "/latest.json")) != pointer:
            raise RuntimeError("Remote pointer changed during retention")
        # Retain unrelated objects, including those added by another process.
        inventory = receipts / "expired.txt"
        inventory.write_text("\n".join(names) + "\n")
        call("delete", destination, "--files-from-raw", str(inventory))
        record.unlink()
        inventory.unlink()


def publish(site, remote, *, model, root, validate, end, archive="0000000000"):
    if model not in ("ch1", "eu"):
        raise ValueError("Unknown ICON source")
    # A dedicated prefix keeps the retained demo in the UI repository unreachable.
    if (
        not re.fullmatch(r"\w[\w.-]*:[\w.-]+/(?:[\w.-]+/)*" + model, remote)
        or ".." in remote
    ):
        raise ValueError(f"Use a dedicated remote:bucket/{model} prefix")
    state = index(site / "latest.json")
    run = state["run"]
    if run <= archive or state["hours"] != end:
        raise ValueError("Only complete, post-demo runs may be published")
    receipts = root / "receipts" / hashlib.sha256(remote.encode()).hexdigest()
    receipts.mkdir(parents=True, exist_ok=True)
    receipt = receipts / "current"
    if receipt.exists() and json.loads(receipt.read_text()) == [remote, run]:
        return

    def call(*args):
        return subprocess.check_output(["rclone", *args], text=True).strip()

    # Distinguish an empty bucket prefix from missing permissions or transient errors.
    objects = call("lsf", remote, "--max-depth", "1").splitlines()
    old = {}
    if "latest.json" in objects:
        old = json.loads(call("cat", remote + "/latest.json"))
        cycle_time(old["run"])
        if old["run"] > run:
            raise ValueError("Remote already has a newer forecast")
    if old.get("run") != run:
        validate(site, run, list(range(1, end + 1)))
        destination = remote + "/" + run
        call(
            "copy",
            str(site / run),
            destination,
            "--immutable",
            "--header-upload",
            "Cache-Control: public,max-age=31536000,immutable",
        )
        call("check", str(site / run), destination, "--size-only")
        latest = root / "upload.json"
        pointer = {**state, "previous": old.get("run")}
        latest.write_text(json.dumps(pointer) + "\n")
        call(
            "copyto",
            str(latest),
            remote + "/latest.json",
            "--ignore-times",
            "--header-upload",
            "Cache-Control: no-cache",
        )
        if json.loads(call("cat", remote + "/latest.json")) != pointer:
            raise RuntimeError("Remote pointer verification failed")
        files = [
            p.relative_to(site / run).as_posix()
            for p in (site / run).rglob("*")
            if p.is_file()
        ]
        pending = receipts / "pending"
        pending.write_text(json.dumps(dict(destination=destination, files=files)))
        pending.replace(receipts / (run + ".json"))
    else:
        pointer = old
    retire(call, remote, receipts, pointer, archive)
    pending = receipts / "completed"
    pending.write_text(json.dumps([remote, run]))
    pending.replace(receipt)


def write_agent(*, model, root, script, arguments):
    """Prepare an opt-in user agent. Never bootstrap it from the publisher."""
    if model not in ("ch1", "eu"):
        raise ValueError("Unknown ICON source")
    root.mkdir(parents=True, exist_ok=True)
    label = "me.neilgordon.localweatherview." + model
    command = [
        "/usr/bin/caffeinate",
        "-i",
        sys.executable,
        "-u",
        str(script),
        *arguments,
    ]
    config = dict(
        Label=label,
        ProgramArguments=command,
        WorkingDirectory=str(script.parent.parent),
        EnvironmentVariables={"PATH": "/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin"},
        StartInterval=1800,
        RunAtLoad=True,
        ProcessType="Background",
        StandardOutPath=str(root / "publisher.log"),
        StandardErrorPath=str(root / "publisher.log"),
    )
    target = root / (label + ".plist")
    target.write_bytes(plistlib.dumps(config))
    print("Prepared only", target)
