"""Install user launch agents for rolling publication on this Mac."""

import os
import plistlib
import subprocess
import sys
from pathlib import Path

base = Path(__file__).resolve().parents[1]
for kind in sys.argv[1:]:
    script = {"ch1-upload": "fields.py", "cams": "cams.py"}[kind]
    label = "me.neilgordon.localweatherview." + kind
    log = str(base / ".cache" / (kind + ".log"))
    file = Path.home() / "Library/LaunchAgents" / (label + ".plist")
    file.write_bytes(
        plistlib.dumps(
            dict(
                Label=label,
                WorkingDirectory=str(base),
                ProgramArguments=[
                    "/usr/bin/caffeinate",
                    "-i",
                    sys.executable,
                    "-u",
                    str(base / "tools" / script),
                ],
                RunAtLoad=True,
                StartInterval=600 if kind == "ch1-upload" else 1800,
                StandardOutPath=log,
                StandardErrorPath=log,
                ProcessType="Background",
            )
        )
    )
    subprocess.run(
        ["launchctl", "bootstrap", "gui/" + str(os.getuid()), str(file)], check=True
    )
