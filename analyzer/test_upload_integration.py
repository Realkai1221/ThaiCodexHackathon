import asyncio
import io
import json
from pathlib import Path
import sys
import tempfile
import threading
from types import ModuleType
import unittest
from unittest.mock import AsyncMock, Mock, patch

import av
import numpy as np
from fastapi import APIRouter, HTTPException, Request, UploadFile

from analyzer.checker import WindowChecker
from analyzer.server import create_app
from analyzer.upload_integration import CLIP_PATH, MAX_CLIP_BYTES


LOCAL = "http://127.0.0.1:8765"
EXTENSION = "chrome-extension://" + "a" * 32


async def call(app, path, *, method="GET", body=b"", headers=None, disconnect=None):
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
            await (disconnect or asyncio.Event()).wait()
            return {"type": "http.disconnect"}
        delivered = True
        return {"type": "http.request", "body": body, "more_body": False}

    async def send(message):
        messages.append(message)

    await app(scope, receive, send)
    return messages[0]["status"], b"".join(m.get("body", b"") for m in messages)


def make_silent_mp4(seconds):
    output = io.BytesIO()
    with av.open(output, "w", format="mp4") as movie:
        video = movie.add_stream("libx264", rate=2)
        video.width = video.height = 32
        video.pix_fmt = "yuv420p"
        audio = movie.add_stream("aac", rate=48000)
        audio.layout = "mono"
        for _ in range(2 * seconds):
            picture = av.VideoFrame.from_ndarray(np.zeros((32, 32, 3), dtype=np.uint8), format="rgb24")
            movie.mux(video.encode(picture))
            sound = av.AudioFrame.from_ndarray(np.zeros((1, 24000), dtype=np.int16), format="s16", layout="mono")
            sound.sample_rate = 48000
            movie.mux(audio.encode(sound))
        movie.mux(video.encode())
        movie.mux(audio.encode())
    return output.getvalue()


async def upload(app, clip, disconnect=None):
    body = (b'--clip-boundary\r\nContent-Disposition: form-data; name="video"; filename="clip.mp4"\r\n'
            b'Content-Type: video/mp4\r\n\r\n' + clip + b'\r\n--clip-boundary--\r\n')
    return await call(app, CLIP_PATH, method="POST", body=body, disconnect=disconnect,
                      headers={"origin": LOCAL, "content-type": "multipart/form-data; boundary=clip-boundary"})


class UploadIntegrationTests(unittest.IsolatedAsyncioTestCase):
    async def test_medicine_notices_link_and_shared_assets(self):
        app = create_app()
        self.assertIn(b'href="/site/notices.html"', (await call(app, "/upload/"))[1])
        for asset in ("notices.html", "notices.js", "styles.css", "check.css", "check.html", "index.html"):
            self.assertEqual((await call(app, "/site/" + asset))[0], 200, asset)
        status, body = await call(app, "/site/data/counterfeit-notices.json")
        self.assertEqual(status, 200)
        self.assertIn("allergin-syrup-l2511035", [n["id"] for n in json.loads(body)["notices"]])

    async def test_real_mp4_reaches_checker_in_memory_and_on_disk(self):
        mp4 = make_silent_mp4(1)
        # A free-space MP4 box changes the multipart storage path without changing the media.
        box_size = 1024 * 1024
        free_box = box_size.to_bytes(4, "big") + b"free" + bytes(box_size - 8)
        self.assertLess(len(mp4), box_size)
        app = create_app()
        app.state.checker = AsyncMock()
        app.state.checker.check_window.return_value = {"state": "quiet"}
        for storage, clip in [("in memory", mp4), ("on disk", mp4 + free_box)]:
            with self.subTest(storage=storage):
                app.state.checker.check_window.reset_mock()
                status, data = await upload(app, clip)
                self.assertEqual(status, 200, data)
                report = json.loads(data)
                self.assertEqual((report["checkedWindows"], report["totalWindows"], report["findings"]), (1, 1, []))
                app.state.checker.check_window.assert_awaited_once()

    async def test_disconnect_discards_active_and_queued_upload_windows(self):
        loop = asyncio.get_running_loop()
        started, finish = asyncio.Event(), threading.Event()
        recognizer = Mock()

        def recognize(*args):
            loop.call_soon_threadsafe(started.set)
            if not finish.wait(timeout=5):
                raise AssertionError("The test did not release the inference worker")
            return "", "", ""

        recognizer.recognize.side_effect = recognize
        checker = WindowChecker(recognizer)
        submitted = asyncio.Queue()
        check_window = checker.check_window

        async def observed_check(**window):
            submitted.put_nowait(None)
            return await check_window(**window)

        app = create_app()
        app.state.checker = checker
        long_clip = make_silent_mp4(9)  # Three windows on a connected request.
        running_gone, queued_gone = asyncio.Event(), asyncio.Event()
        live_window = {"audio": b"audio", "start_frame": b"first", "end_frame": b"last", "wait": False}
        try:
            async with asyncio.timeout(3):
                with patch.object(checker, "check_window", observed_check):
                    running = asyncio.create_task(upload(app, long_clip, running_gone))
                    await submitted.get()
                    await started.wait()
                    queued = asyncio.create_task(upload(app, long_clip, queued_gone))
                    await submitted.get()
                    queued_gone.set()
                    self.assertEqual((await queued)[0], 499)
                    running_gone.set()
                    self.assertEqual((await running)[0], 499)
                    self.assertTrue(submitted.empty())
                with self.assertRaises(HTTPException) as busy:
                    await check_window(**live_window)
                self.assertEqual(busy.exception.status_code, 429)
                self.assertEqual(recognizer.recognize.call_count, 1)
        finally:
            finish.set()

        status, body = await upload(app, make_silent_mp4(1))
        self.assertEqual((status, json.loads(body)["checkedWindows"]), (200, 1))
        self.assertEqual((await check_window(**live_window))["state"], "quiet")
        self.assertEqual(recognizer.recognize.call_count, 3)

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
