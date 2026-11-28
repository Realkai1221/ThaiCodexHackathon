import asyncio
import json
from pathlib import Path
import sys
import tempfile
from types import ModuleType
import unittest
from unittest.mock import patch

from fastapi import APIRouter, Request, UploadFile

from analyzer.server import create_app
from analyzer.upload_integration import CLIP_PATH, MAX_CLIP_BYTES


LOCAL = "http://127.0.0.1:8765"
EXTENSION = "chrome-extension://" + "a" * 32


async def call(app, path, *, method="GET", body=b"", headers=None):
    """Send one ASGI request through the real middleware without a socket or model download."""
    fields = {"host": "127.0.0.1:8765", "content-length": str(len(body)), **(headers or {})}
    scope = {"type": "http", "asgi": {"version": "3.0", "spec_version": "2.4"},
             "http_version": "1.1", "scheme": "http", "method": method,
             "path": path, "raw_path": path.encode(), "query_string": b"",
             "headers": [(k.encode(), v.encode()) for k, v in fields.items()]}
    messages = []
    delivered = False

    async def receive():
        nonlocal delivered
        if delivered:
            await asyncio.Event().wait()
        delivered = True
        return {"type": "http.request", "body": body, "more_body": False}

    async def send(message):
        messages.append(message)

    await app(scope, receive, send)
    return messages[0]["status"], b"".join(m.get("body", b"") for m in messages)


class UploadIntegrationTests(unittest.IsolatedAsyncioTestCase):
    async def test_person_one_components_mount_after_restart(self):
        module = ModuleType("analyzer.clips")
        module.router = APIRouter()

        @module.router.post(CLIP_PATH)
        async def clip(request: Request, video: UploadFile):
            return {"filename": video.filename, "bytes": len(await video.read()),
                    "shared_checker": request.app.state.checker}

        with tempfile.TemporaryDirectory() as folder, patch.dict(sys.modules, {"analyzer.clips": module}):
            root = Path(folder)
            (root / "index.html").write_text("Choose a clip")
            (root / "upload.js").write_text("/* upload client */")
            app = create_app(root)
            app.state.checker = "same application"
            self.assertEqual((await call(app, "/upload"))[0], 307)
            self.assertEqual(await call(app, "/upload/"), (200, b"Choose a clip"))
            self.assertEqual((await call(app, "/upload/upload.js"))[0], 200)
            body = (b'--test\r\nContent-Disposition: form-data; name="video"; filename="clip.mp4"\r\n'
                    b'Content-Type: video/mp4\r\n\r\n123\r\n--test--\r\n')
            status, data = await call(app, CLIP_PATH, method="POST", body=body,
                                      headers={"origin": LOCAL, "content-type": "multipart/form-data; boundary=test"})
            self.assertEqual(status, 200)
            self.assertEqual(json.loads(data), {"filename": "clip.mp4", "bytes": 3, "shared_checker": "same application"})

    async def test_absent_components_and_route_specific_limits(self):
        with tempfile.TemporaryDirectory() as folder, patch.dict(sys.modules, {"analyzer.clips": None}):
            app = create_app(Path(folder))
            self.assertEqual((await call(app, "/upload/"))[0], 503)
            for path, origin, size, expected in [
                (CLIP_PATH, LOCAL, 12 * 1024**2, 503),
                (CLIP_PATH, LOCAL, MAX_CLIP_BYTES + 65537, 413),
                (CLIP_PATH, "http://localhost:8000", 0, 403),
                (CLIP_PATH, EXTENSION, 0, 403),
                ("/analyze", LOCAL, 0, 403),
                ("/analyze", EXTENSION, 12 * 1024**2, 413),
                ("/analyze", EXTENSION, 0, 422),
            ]:
                with self.subTest(path=path, origin=origin, size=size):
                    status, _ = await call(app, path, method="POST", headers={"origin": origin, "content-length": str(size)})
                    self.assertEqual(status, expected)
