"""Serve the AI product investigator. Standard library only.

    export OPENAI_API_KEY=...        # never commit it
    python3 -m analyzer.agent_api    # http://127.0.0.1:8767/agent/
"""

import json
import mimetypes
import os
import re
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from .agent import DEFAULT_MODEL, AgentError, investigate

ROOT = Path(__file__).resolve().parent.parent
PAGE_DIR = ROOT / "web" / "agent"
SITE_DIR = ROOT / "dist"
SAMPLES = {f"scene-{i}.jpg": ROOT / "dist" / "media" / f"scene-{i}.jpg" for i in (1, 2, 3)}
EXTENSION_ORIGIN = re.compile(r"chrome-extension://[a-p]{32}")
MAX_BODY = 9 * 1024 * 1024
PORT = int(os.environ.get("AGENT_PORT", "8767"))
TYPES = {".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8",
         ".css": "text/css; charset=utf-8", ".jpg": "image/jpeg", ".png": "image/png"}


class Handler(BaseHTTPRequestHandler):
    server_version = "CheckBeforeBuyingAgent/1"

    def log_message(self, fmt, *args):  # keep images and transcripts out of the terminal
        if args and str(args[0]).startswith("POST"):
            return
        super().log_message(fmt, *args)

    def _allowed_host(self):
        host = (self.headers.get("Host") or "").split(":")[0]
        return host in ("127.0.0.1", "localhost")

    def _cors(self):
        origin = self.headers.get("Origin")
        if origin and EXTENSION_ORIGIN.fullmatch(origin):
            self.send_header("Access-Control-Allow-Origin", origin)
            self.send_header("Vary", "Origin")

    def _send(self, status, body, kind="application/json; charset=utf-8"):
        data = body if isinstance(body, bytes) else json.dumps(body, ensure_ascii=False).encode()
        self.send_response(status)
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self._cors()
        self.end_headers()
        self.wfile.write(data)

    def do_OPTIONS(self):
        self.send_response(204)
        self._cors()
        self.send_header("Access-Control-Allow-Methods", "POST, GET")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.end_headers()

    def do_GET(self):
        if not self._allowed_host():
            return self._send(403, {"detail": "Use 127.0.0.1 or localhost."})
        path = self.path.split("?")[0]
        if path in ("/", "/agent"):
            self.send_response(302)
            self.send_header("Location", "/agent/")
            return self.end_headers()
        if path == "/health":
            return self._send(200, {"status": "ready", "model": os.environ.get("AGENT_MODEL", DEFAULT_MODEL),
                                    "key": bool(os.environ.get("OPENAI_API_KEY"))})
        if path.startswith("/site/"):
            file = (SITE_DIR / path.removeprefix("/site/")).resolve()
            if file.is_relative_to(SITE_DIR) and file.is_file():
                return self._send(200, file.read_bytes(), mimetypes.guess_type(file.name)[0] or "application/octet-stream")
            return self._send(404, {"detail": "Not found."})
        if path.startswith("/agent/samples/") and path.rsplit("/", 1)[1] in SAMPLES:
            return self._send(200, SAMPLES[path.rsplit("/", 1)[1]].read_bytes(), "image/jpeg")
        name = path[len("/agent/"):] or "index.html" if path.startswith("/agent/") else None
        file = (PAGE_DIR / name).resolve() if name else None
        if file and file.parent == PAGE_DIR and file.is_file() and file.suffix in TYPES:
            return self._send(200, file.read_bytes(), TYPES[file.suffix])
        self._send(404, {"detail": "Not found."})

    def do_POST(self):
        if not self._allowed_host():
            return self._send(403, {"detail": "Use 127.0.0.1 or localhost."})
        origin = self.headers.get("Origin")
        if origin and not (origin == f"http://{self.headers.get('Host')}" or EXTENSION_ORIGIN.fullmatch(origin)):
            return self._send(403, {"detail": "This origin cannot use the agent."})
        if self.path != "/api/agent/investigate":
            return self._send(404, {"detail": "Not found."})
        length = self.headers.get("Content-Length", "")
        if not length.isdecimal() or int(length) > MAX_BODY:
            return self._send(413, {"detail": "Send one image of at most 6 MB."})
        try:
            body = json.loads(self.rfile.read(int(length)))
            result = investigate(str(body.get("image", "")), str(body.get("transcript", ""))[:4000],
                                 str(body.get("label", ""))[:300])
        except json.JSONDecodeError:
            return self._send(400, {"detail": "Send JSON with an image data URL."})
        except AgentError as exc:
            return self._send(502 if "OpenAI" in str(exc) else 400, {"detail": str(exc)})
        except Exception as exc:  # noqa: BLE001 - report, never crash the demo server
            return self._send(500, {"detail": f"The agent failed ({type(exc).__name__})."})
        self._send(200, result)


def main():
    if not os.environ.get("OPENAI_API_KEY"):
        print("Warning: OPENAI_API_KEY is not set. The page will load but investigations will fail.")
    server = ThreadingHTTPServer(("127.0.0.1", PORT), Handler)
    print(f"AI product investigator: http://127.0.0.1:{PORT}/agent/")
    server.serve_forever()


if __name__ == "__main__":
    main()
