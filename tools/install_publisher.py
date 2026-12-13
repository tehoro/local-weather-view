"""Install this user's independent WRF Pages publisher on macOS."""

from pathlib import Path
import os, plistlib, shutil, subprocess, sys

root = Path(__file__).resolve().parents[1]
label = "me.neilgordon.localweatherview.publish"
home = Path.home()
plist = home / "Library/LaunchAgents" / (label + ".plist")
cycles = Path(sys.argv[1]).resolve(strict=True)
log = home / "Library/Logs/CookStraitWRF" / "local-weather-view.log"
log.parent.mkdir(parents=True, exist_ok=True)
config = dict(
    Label=label,
    ProgramArguments=[
        "/usr/bin/caffeinate",
        "-i",
        sys.executable,
        "-u",
        str(root / "tools/publish_wrf.py"),
        str(cycles),
    ],
    WorkingDirectory=str(root),
    EnvironmentVariables={
        "PATH": str(Path(shutil.which("gh")).parent) + ":/usr/bin:/bin:/usr/sbin:/sbin"
    },
    StartInterval=180,
    RunAtLoad=True,
    ProcessType="Background",
    StandardOutPath=str(log),
    StandardErrorPath=str(log),
)
domain = "gui/" + str(os.getuid())
if plist.exists() and plistlib.loads(plist.read_bytes()) != config:
    raise SystemExit("Existing LaunchAgent differs, inspect before replacing it")
plist.write_bytes(plistlib.dumps(config))
subprocess.run(["launchctl", "bootstrap", domain, str(plist)], check=True)
