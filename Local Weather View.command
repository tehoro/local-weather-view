#!/bin/zsh
set -eu
cd "${0:A:h}"
if [[ ! -x .venv/bin/python || ! -d node_modules/leaflet ]]; then
  echo "Install the local dependencies described in README.md first."
  exit 1
fi
if ! curl -fsS http://127.0.0.1:18748/area.json >/dev/null 2>&1; then
  .venv/bin/python tools/explore.py &
  server=$!
  trap 'kill "$server" 2>/dev/null || true' EXIT
  for attempt in {1..60}; do
    curl -fsS http://127.0.0.1:18748/area.json >/dev/null 2>&1 && break
    sleep 0.25
  done
fi
open http://127.0.0.1:18748/
if [[ -n "${server:-}" ]]; then wait "$server"; fi
