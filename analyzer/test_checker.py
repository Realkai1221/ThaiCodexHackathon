import asyncio
import io
import threading
import unittest
from unittest.mock import Mock, patch

from fastapi import HTTPException
from PIL import Image

from analyzer.checker import MAX_FRAME, WindowChecker
from analyzer.evidence import SARA_RECORD
from analyzer.recognition import InvalidCapture


class CheckerTests(unittest.IsolatedAsyncioTestCase):
    window = {"audio": b"audio", "start_frame": b"first", "end_frame": b"last"}

    async def test_shared_result_and_input_order(self):
        recognizer = Mock()
        recognizer.recognize.return_value = ("ครีมนี้ใช้รักษาข้ออักเสบได้ค่ะ", "Planty Life", "Planty Life")
        checker = WindowChecker(recognizer)
        finding = await checker.check_window(**self.window)
        self.assertEqual(finding["state"], "warning")
        self.assertIsNotNone(finding["source"])
        recognizer.recognize.assert_called_once_with(b"audio", b"last", b"first")

    async def test_middle_frames_must_support_the_same_counterfeit_lot(self):
        label = "SIDEGRA 100 mg LOT A665200"
        recognizer = Mock()
        recognizer.recognize.return_value = ("ดูเลขรุ่นบนฉลากค่ะ", label, label)
        checker = WindowChecker(recognizer)
        frame = io.BytesIO()
        Image.new("RGB", (8, 8)).save(frame, format="JPEG")
        for middle, expected in [(label, "warning"), (label[:-1], "unknown"),
                                 ("ALLERGIN SYRUP LOT L2511035", "unknown"), ("", "unknown")]:
            with self.subTest(middle=middle):
                recognizer.read_label.return_value = middle
                finding = await checker.check_window(**self.window, interior_frames=[frame.getvalue()])
                self.assertEqual(finding["state"], expected)

    async def test_live_printed_label_requires_two_agreeing_observations(self):
        frames = []
        for color in ("white", "gray"):
            image = io.BytesIO()
            Image.new("RGB", (8, 8), color).save(image, "JPEG")
            frames.append(image.getvalue())
        recognizer = Mock()
        checker = WindowChecker(recognizer)
        label = "SaRa\nPARACETAMOL TABLETS 500 mg"
        recognizer.read_label.return_value = label
        finding = await checker.check_printed_claim(*frames)
        self.assertEqual((finding["state"], finding["scope"], finding["printedQuote"]),
                         ("match", "printed-label", label))
        self.assertEqual(finding["source"], SARA_RECORD)
        self.assertEqual(finding["transcript"], "")
        for other in ["SaRa", label.replace("500", "250"), label + "\nIbuprofen"]:
            recognizer.read_label.side_effect = [label, other]
            self.assertIsNone(await checker.check_printed_claim(*frames))
        recognizer.read_thai_text.assert_not_called()
        recognizer.recognize.assert_not_called()

    async def test_overlapping_pairs_reuse_only_a_recent_independent_positive_read(self):
        frames = []
        for color in ("white", "gray", "black"):
            image = io.BytesIO()
            Image.new("RGB", (8, 8), color).save(image, "JPEG")
            frames.append(image.getvalue())
        first, second, third = frames
        recognizer = Mock()
        checker = WindowChecker(recognizer)
        label = "SaRa\nPARACETAMOL TABLETS 500 mg"
        recognizer.read_label.side_effect = {first: "", second: label, third: label}.get
        with patch("analyzer.checker.time") as now:
            now.monotonic.return_value = 10
            self.assertIsNone(await checker.check_printed_claim(first, second))
            now.monotonic.return_value = 10.5
            recognizer.read_label.reset_mock()
            self.assertEqual((await checker.check_printed_claim(second, third))["state"], "match")
            recognizer.read_label.assert_called_once_with(third)
            now.monotonic.return_value = 12
            recognizer.read_label.reset_mock()
            self.assertEqual((await checker.check_printed_claim(third, second))["state"], "match")
            self.assertEqual(recognizer.read_label.call_count, 2)
            self.assertIsNone(await checker.check_printed_claim(second, second))

    async def test_media_and_service_failures_release_the_slot(self):
        recognizer = Mock()
        recognizer.recognize.side_effect = [InvalidCapture("Invalid frame."), RuntimeError(), ("", "", "")]
        checker = WindowChecker(recognizer)
        with self.assertRaises(HTTPException) as error:
            await checker.check_window(**{**self.window, "start_frame": bytes(MAX_FRAME + 1)})
        self.assertEqual(error.exception.status_code, 413)
        recognizer.recognize.assert_not_called()
        with self.assertRaises(HTTPException) as error:
            await checker.check_window(**self.window)
        self.assertEqual(error.exception.status_code, 422)
        with self.assertLogs(level="ERROR"), self.assertRaises(HTTPException) as error:
            await checker.check_window(**self.window)
        self.assertEqual(error.exception.status_code, 503)
        self.assertEqual((await checker.check_window(**self.window, wait=False))["state"], "quiet")

    async def test_concurrent_and_cancelled_requests_hold_one_inference_slot(self):
        started = asyncio.Event()
        finish = threading.Event()
        loop = asyncio.get_running_loop()

        def recognize(audio, end_frame, start_frame):
            loop.call_soon_threadsafe(started.set)
            if not finish.wait(timeout=3):
                raise AssertionError("Test did not release the active recognition")
            return "", "", ""

        recognizer = Mock()
        recognizer.recognize.side_effect = recognize
        checker = WindowChecker(recognizer, wait_timeout=0.05)
        active = asyncio.create_task(checker.check_window(**self.window))
        try:
            await asyncio.wait_for(started.wait(), timeout=1)
            active.cancel()
            with self.assertRaises(asyncio.CancelledError):
                await active
            # Both a live click and a clip-window timeout must respect the
            # cancelled request's still-running recognition.
            for wait in (False, True):
                with self.assertRaises(HTTPException) as error:
                    await checker.check_window(**self.window, wait=wait)
                self.assertEqual(error.exception.status_code, 429)
                self.assertEqual(error.exception.headers, {"Retry-After": "1"})
            waiting = asyncio.create_task(checker.check_window(**self.window))
            await asyncio.sleep(0)
            waiting.cancel()
            with self.assertRaises(asyncio.CancelledError):
                await waiting
            self.assertEqual(recognizer.recognize.call_count, 1)
        finally:
            finish.set()
        self.assertEqual((await checker.check_window(**self.window))["state"], "quiet")
        self.assertEqual(recognizer.recognize.call_count, 2)
        await checker.close()
        recognizer.work.cleanup.assert_called_once()
