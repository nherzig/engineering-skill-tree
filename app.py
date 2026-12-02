"""Run the offline editor on the loopback interface."""

import base64
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import mimetypes
from pathlib import Path
from threading import Timer
import argparse
import traceback
import webbrowser

from workbook import export_excel, import_excel, inspect_excel


ROOT = Path(__file__).resolve().parent
STATIC = {
    "/": "index.html", "/style.css": "style.css", "/app.js": "app.js",
    "/model.js": "model.js", "/graph.js": "graph.js", "/sample.json": "sample.json",
    "/placement.js": "placement.js", "/routing.js": "routing.js",
}


class Handler(BaseHTTPRequestHandler):
    def reply(self, data, mime, status=200):
        self.send_response(status)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Security-Policy", "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; object-src 'none'; frame-ancestors 'none'")
        self.end_headers()
        self.wfile.write(data)

    def json(self, data, status=200):
        self.reply(json.dumps(data, ensure_ascii=False, allow_nan=False).encode(), "application/json; charset=utf-8", status)

    def allowed_host(self):
        return self.headers.get("Host") == f"127.0.0.1:{self.server.server_port}"

    def do_GET(self):
        if not self.allowed_host():
            self.send_error(HTTPStatus.FORBIDDEN)
            return
        name = STATIC.get(self.path)
        if not name or not (ROOT / name).is_file():
            self.send_error(HTTPStatus.NOT_FOUND)
            return
        mime = "text/javascript" if name.endswith(".js") else mimetypes.guess_type(name)[0] or "application/octet-stream"
        self.reply((ROOT / name).read_bytes(), mime)

    def do_POST(self):
        allowed_origin = f"http://127.0.0.1:{self.server.server_port}"
        if not self.allowed_host() or self.headers.get("Origin", allowed_origin) != allowed_origin:
            self.send_error(HTTPStatus.FORBIDDEN)
            return
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if not 0 < length <= 15_000_000 or self.headers.get_content_type() != "application/json":
                raise ValueError("Choose a supported file under 10 MB.")
            payload = json.loads(self.rfile.read(length))
            if self.path in {"/api/inspect", "/api/import"}:
                data = base64.b64decode(payload["data"], validate=True)
                if self.path == "/api/inspect":
                    self.json(inspect_excel(data))
                else:
                    self.json(import_excel(data, payload["filename"], payload["sheet"],
                                           payload["header"], payload["mapping"], payload.get("confirmCombined", False)))
            elif self.path == "/api/excel":
                self.reply(export_excel(payload), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
            elif self.path == "/api/powerpoint":
                from powerpoint import export_powerpoint
                self.reply(export_powerpoint(payload), "application/vnd.openxmlformats-officedocument.presentationml.presentation")
            else:
                self.send_error(HTTPStatus.NOT_FOUND)
        except (ValueError, KeyError, TypeError) as error:
            self.json({"error": str(error)}, 400)
        except Exception:
            self.log_error("Request failed: %s", self.path)
            traceback.print_exc()
            self.json({"error": "The operation failed. Check the file and try again."}, 500)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=0, help="Use a specific local port (default: choose a free port).")
    parser.add_argument("--no-browser", action="store_true")
    args = parser.parse_args()
    with ThreadingHTTPServer(("127.0.0.1", args.port), Handler) as server:
        url = f"http://127.0.0.1:{server.server_port}/"
        print(f"Engineering Skill Tree Builder\n{url}\nKeep this window open while editing. Press Ctrl+C to stop.", flush=True)
        if not args.no_browser:
            Timer(0.3, webbrowser.open, args=(url,)).start()
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()
