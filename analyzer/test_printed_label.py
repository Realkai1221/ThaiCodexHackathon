import asyncio
import json
import threading
import unittest
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock, patch

import numpy as np
from fastapi import HTTPException

from analyzer.checker import WindowChecker
from analyzer.clips import check_clip_windows, compare_upload_frames, label_times, windows
from analyzer.evidence import SARA_RECORD
from analyzer.printed_label import compare_neighbors, printed_fields


PACK = "SaRa\nPARACETAMOL TABLETS 500 mg"


class PrintedLabelTests(unittest.TestCase):
    def test_verbatim_fields_survive_english_or_thai_matching(self):
        self.assertEqual(printed_fields("header\n" + PACK + "\nFOR RELIEF OF FEVER AND PAIN"), PACK)
        thai = "ซาร่า\nพาราเซตามอล ๕๐๐ มิลลิกรัมต่อเม็ด"
        self.assertEqual(printed_fields(thai), thai)

    def test_incomplete_unclear_or_conflicting_fields_abstain(self):
        for text in ["", "SaRa", "PARACETAMOL TABLETS 500 mg", "BASARA\nPARACETAMOL TABLETS 500 mg",
                     PACK.replace("500", "5.00"), PACK.replace("500", "1500"), PACK.replace("500", "650"),
                     PACK.replace("PARACETAMOL", "PARACETAM0L"), PACK.replace("TABLETS ", ""),
                     PACK + "/5 mL", PACK + "\nThis is NOT paracetamol", PACK + "\n250 mg",
                     PACK + "\nLoratadine 500 mg", PACK + "\nIBUPROFEN", PACK + "\nWITH CAFFEINE",
                     PACK + "\nPlanty Life", PACK + "\nSIDEGRA", PACK + "\nVitamin C",
                     PACK + "\n1A 999/99", PACK + "\nFAKE", PACK + "\nยาปลอม"]:
            with self.subTest(text=text):
                self.assertIsNone(printed_fields(text))

    def test_candidates_need_two_different_clear_frames(self):
        lookup = {b"one": PACK, b"two": "heading\n" + PACK, b"blurred": "PARACETAMOL 50 ?"}
        ocr = Mock(side_effect=lookup.get)
        cache = {}
        self.assertIsNone(compare_neighbors((1000, b"one"), [(500, b"blurred"), (1500, b"one")], ocr, cache))
        result = compare_neighbors((1000, b"one"), [(1500, b"two")], ocr, cache)
        self.assertEqual((result["startMs"], result["endMs"], result["labelText"]), (1000, 1500, PACK))
        self.assertEqual(result["source"], SARA_RECORD)
        self.assertEqual(ocr.call_count, 3)


class PrintedUploadTests(unittest.IsolatedAsyncioTestCase):
    async def test_uniform_anchor_sampling_and_separate_report_for_quiet_audio(self):
        recognizer = Mock()
        recognizer.recognize.return_value = ("", "", "")
        recognizer.read_label.side_effect = lambda f: PACK if f in (b"1.0", b"1.5") else ""
        checker = WindowChecker(recognizer)
        segments = windows(2000)
        labels = {t: str(t).encode() for start, end in segments for t in label_times(start, end)}
        with patch("analyzer.clips.encode_window", return_value=b"audio"):
            result = await check_clip_windows(checker, 2000, segments, np.zeros(2 * 48000), labels)
        report = json.loads(result.body)
        self.assertEqual(report["findings"], [])
        self.assertEqual(len(report["screenComparisons"]), 1)
        self.assertEqual(report["screenComparisons"][0]["labelText"], PACK)
        self.assertEqual(report["checkedWindows"], 1)

    async def test_spoken_match_avoids_duplicate_comparison(self):
        checker = SimpleNamespace(check_window=AsyncMock(return_value={"state": "match", "source": SARA_RECORD}),
                                  compare_printed_labels=AsyncMock())
        segments = windows(1000)
        labels = {t: b"frame" for t in label_times(0, 1000)}
        with patch("analyzer.clips.encode_window", return_value=b"audio"):
            result = await check_clip_windows(checker, 1000, segments, np.zeros(48000), labels)
        self.assertNotIn("screenComparisons", json.loads(result.body))
        checker.compare_printed_labels.assert_not_awaited()

    async def test_cancelled_ocr_cannot_overlap_a_live_capture(self):
        started = asyncio.Event()
        finish = threading.Event()
        loop = asyncio.get_running_loop()

        def ocr(frame):
            loop.call_soon_threadsafe(started.set)
            finish.wait(timeout=3)
            return ""

        checker = WindowChecker(SimpleNamespace(read_label=ocr))
        task = asyncio.create_task(compare_upload_frames(checker, 1000, {0.0: b"a", 0.5: b"b"}))
        try:
            await asyncio.wait_for(started.wait(), timeout=1)
            task.cancel()
            with self.assertRaises(asyncio.CancelledError):
                await task
            with self.assertRaises(HTTPException) as error:
                await checker.check_window(audio=b"a", start_frame=b"s", end_frame=b"e", wait=False)
            self.assertEqual(error.exception.status_code, 429)
        finally:
            finish.set()
