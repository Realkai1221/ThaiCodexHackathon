"""Local-only SureKon preview and same-origin adapter for the two existing services."""
from functools import partial
from http.client import HTTPConnection, HTTPException
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import errno
import json
import re
import sys
from urllib.parse import unquote, urlsplit
import webbrowser

ROOT = Path(__file__).resolve().parent
PORT = 4388
API = {"/api/clips/analyze": (8765, 2 * 1024**3 + 64 * 1024), "/api/agent/investigate": (8767, 9 * 1024**2)}
HEALTH = {"/status/upload": 8765, "/status/agent": 8767}

class Preview(SimpleHTTPRequestHandler):
    def list_directory(self, path):
        self.send_error(404)
        return None

    def translate_path(self, path):
        name = unquote(urlsplit(path).path).lstrip("/")
        root = ROOT / "dist"
        target = (root / name).resolve()
        return str(target if target.is_relative_to(root) else root / "not-found")

    def json_error(self, code, message):
        body = json.dumps({"detail": message}).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        path = urlsplit(self.path).path
        if path in HEALTH:
            return self.forward(HEALTH[path], "GET", "/health")
        if path == "/api/clips/progress":
            return self.forward(8765, "GET", self.path)
        return super().do_GET()

    def do_POST(self):
        if self.path not in API:
            return self.json_error(404, "Unknown service.")
        host = self.headers.get("Host", "")
        origin = self.headers.get("Origin")
        if host not in (f"127.0.0.1:{PORT}", f"localhost:{PORT}") or origin not in (None, f"http://{host}"):
            return self.json_error(403, "Open the local SureKon preview to submit.")
        port, limit = API[self.path]
        size = self.headers.get("Content-Length", "")
        if not size.isdecimal() or int(size) > limit:
            return self.json_error(413, "The selected file exceeds the size limit.")
        self.forward(port, "POST", self.path, int(size))

    def forward(self, port, method, route, length=None):
        conn = HTTPConnection("127.0.0.1", port, timeout=600 if length is not None else 2)
        try:
            if length is None:
                conn.request(method, route)
            else:
                conn.putrequest(method, route)
                conn.putheader("Origin", f"http://127.0.0.1:{port}")
                conn.putheader("Content-Type", self.headers.get("Content-Type", ""))
                conn.putheader("Content-Length", str(length))
                conn.endheaders()
                while length:
                    block = self.rfile.read(min(262144, length))
                    if not block:
                        return self.json_error(400, "The upload was interrupted.")
                    conn.send(block)
                    length -= len(block)
            response = conn.getresponse()
            data = response.read()
        except (OSError, HTTPException):
            return self.json_error(503, "Local service unavailable. Start the service and retry.")
        finally:
            conn.close()
        self.send_response(response.status)
        self.send_header("Content-Type", response.getheader("Content-Type", "application/json"))
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def send_head(self):
        path = Path(self.translate_path(self.path))
        request = self.headers.get("Range")
        if not request or path.suffix not in (".mp4", ".m4a") or not path.is_file():
            return super().send_head()
        size = path.stat().st_size
        match = re.fullmatch(r"bytes=(\d*)-(\d*)", request)
        first, last = match.groups() if match else ("", "")
        start = int(first) if first else max(0, size - int(last or 0))
        end = min(int(last), size - 1) if first and last else size - 1
        if start > end:
            self.send_response(416)
            self.send_header("Content-Range", f"bytes */{size}")
            self.end_headers()
            return None
        stream = path.open("rb")
        stream.seek(start)
        self.remaining = end - start + 1
        self.send_response(206)
        self.send_header("Content-Type", self.guess_type(str(path)))
        self.send_header("Accept-Ranges", "bytes")
        self.send_header("Content-Range", f"bytes {start}-{end}/{size}")
        self.send_header("Content-Length", str(self.remaining))
        self.end_headers()
        return stream

    def copyfile(self, source, outputfile):
        if not hasattr(self, "remaining"):
            return super().copyfile(source, outputfile)
        while self.remaining:
            block = source.read(min(65536, self.remaining))
            if not block:
                break
            outputfile.write(block)
            self.remaining -= len(block)
        del self.remaining

def existing_preview():
    conn = HTTPConnection("127.0.0.1", PORT, timeout=2)
    try:
        conn.request("GET", "/")
        response = conn.getresponse()
        return response.status == 200 and b'<meta name="application-name" content="SureKon">' in response.read(65536)
    except (OSError, HTTPException):
        return False
    finally:
        conn.close()


if __name__ == "__main__":
    url = f"http://127.0.0.1:{PORT}/"
    try:
        server = ThreadingHTTPServer(("127.0.0.1", PORT), partial(Preview, directory=ROOT / "dist"))
    except OSError as exc:
        if exc.errno != errno.EADDRINUSE:
            raise
        if not existing_preview():
            sys.exit(f"Another application is using port {PORT}.")
        print(f"SureKon is already running at {url}", flush=True)
        if "--open" in sys.argv:
            webbrowser.open(url)
        sys.exit(0)
    with server:
        print(f"SureKon · {url}", flush=True)
        if "--open" in sys.argv:
            webbrowser.open(url)
        server.serve_forever()
