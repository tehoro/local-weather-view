"""Local on-demand trial. Only a manually selected forecast window may be built."""

import argparse
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
import traceback
from grindelwald import build


class View(BaseHTTPRequestHandler):
    def do_GET(self):
        if self.headers.get(
            "Host"
        ) != f"127.0.0.1:{self.server.server_port}" or self.headers.get(
            "Sec-Fetch-Site"
        ) not in (None, "none", "same-origin"):
            return self.send_error(403)
        if self.path.split("?")[0] != "/":
            return self.send_error(404)
        if self.server.page is None:
            try:
                build(*self.server.window)
                self.server.page = Path(
                    "dist/local-weather-view-grindelwald.html"
                ).read_bytes()
            except Exception:
                traceback.print_exc()
                return self.send_error(
                    503, "Could not prepare this run. Check the local log."
                )
        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(self.server.page)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(self.server.page)


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("run")
    p.add_argument("step", type=int)
    p.add_argument("--through", type=int)
    p.add_argument("--port", type=int, default=18747)
    args = p.parse_args()
    with HTTPServer(("127.0.0.1", args.port), View) as server:
        server.window = (
            args.run,
            args.step,
            args.through if args.through is not None else args.step,
        )
        server.page = None
        print(f"Open http://127.0.0.1:{args.port}/ to request the view.", flush=True)
        server.serve_forever()
