"""Choose all overdue hosted feeds when GitHub delivers a scheduled event."""
from datetime import datetime, timedelta, timezone
import json
import sys
from urllib.request import Request, urlopen

# First check after 00 and 12 UTC, as in forecast.yml.
CHECKS = {"eu": (4, 17), "ch1": (2, 37), "cams": (9, 47), "iconz": (3, 27)}


def latest(model):
    url = f"https://lwv-fields.neilgordon.workers.dev/{model}/latest.json"
    with urlopen(Request(url, headers={"User-Agent": "LocalWeatherView-forecast-check"}), timeout=12) as response:
        return json.load(response)


def due(now, read=latest):
    models = []
    for model, (hours, minutes) in CHECKS.items():
        t = now - timedelta(hours=hours, minutes=minutes)
        expected = t.replace(hour=t.hour // 12 * 12).strftime("%Y%m%d%H")
        try:
            info = read(model)
            run = info["run"]
            if model == "iconz":
                run = min(run, read("iconau")["run"])
            if run >= expected and (model != "cams" or run in info.get("profiles", [])):
                continue
        except (OSError, ValueError, TypeError, KeyError) as exc:
            # Let the normal publisher retry and verify its own pointer.
            print(f"{model} index unavailable: {exc}", file=sys.stderr)
        models.append(model)
    return models


if __name__ == "__main__":
    name = sys.argv[1]
    if name in CHECKS:
        models = [name]
    elif name == "due":
        models = due(datetime.now(timezone.utc))
    else:
        raise SystemExit("Unknown forecast model")
    print("models=" + json.dumps(models, separators=(",", ":")))
