import asyncio
import io
import json
import math
import unittest
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

import numpy as np
from fastapi import HTTPException
from PIL import Image
from starlette.datastructures import UploadFile

from analyzer.clips import SAMPLE_RATE, analyze_upload, decode_audio, decode_clip, decode_labels, label_times, windows
from analyzer.evidence import assess
from analyzer.recognition import InvalidCapture
from analyzer.upload_integration import MAX_CLIP_BYTES


def color(data):
    with Image.open(io.BytesIO(data)) as image:
        return image.getpixel((0, 0))


class VideoFrame:
    width = height = 32

    def __init__(self, timestamp, shade):
        self.time = timestamp
        self.shade = shade

    def reformat(self, **kwargs):
        return self

    def to_image(self):
        return Image.new("RGB", (self.width, self.height), self.shade)


class ClipTests(unittest.TestCase):
    def test_audio_keeps_the_offset_from_the_video_start(self):
        frame = SimpleNamespace(time=2.5, to_ndarray=lambda: np.full((1, 1600), 16384, dtype=np.int16))
        container = SimpleNamespace(decode=lambda stream: iter([frame]))
        with patch("analyzer.clips.av.AudioResampler", create=True) as resampler:
            resampler.return_value.resample.side_effect = lambda value: [value] if value is not None else []
            audio = decode_audio(container, object(), origin=2, duration=1)
        start = SAMPLE_RATE // 2
        self.assertTrue(np.all(audio[:start] == 0))
        self.assertTrue(np.all(audio[start:start + 1600] == 16384))
        self.assertTrue(np.all(audio[start + 1600:] == 0))

    def test_frame_sampling_follows_presentation_time(self):
        container = SimpleNamespace(decode=lambda stream: iter([VideoFrame(2, "white"), VideoFrame(3, "red")]))
        stream = SimpleNamespace(duration=2, time_base=1, start_time=2)
        end = 2.125
        just_before_end = math.nextafter(end, -math.inf)
        frames = decode_labels(container, stream, [0, 0.125, 0.5, 1.125, just_before_end, end, 2.5], origin=1.875)
        self.assertEqual(color(frames[0]), (0, 0, 0))
        self.assertEqual(color(frames[0.125]), (255, 255, 255))
        self.assertEqual(color(frames[0.5]), (255, 255, 255))
        self.assertGreater(color(frames[1.125])[0], 250)
        self.assertLess(color(frames[1.125])[1], 5)
        self.assertEqual(color(frames[just_before_end]), color(frames[1.125]))
        self.assertEqual(color(frames[end]), (0, 0, 0))
        self.assertEqual(color(frames[2.5]), (0, 0, 0))

    def test_decoding_exposes_each_window_including_the_last_partial_one(self):
        stream = SimpleNamespace(codec_context=SimpleNamespace(width=32, height=32))
        container = SimpleNamespace(
            streams=SimpleNamespace(audio=[object()], video=[stream]), metadata={},
            duration=10_000_000, start_time=0,
        )
        with patch("analyzer.clips.av.open", create=True) as opened, \
                patch("analyzer.clips.decode_audio", return_value=np.zeros(10 * SAMPLE_RATE)), \
                patch("analyzer.clips.decode_labels") as video:
            opened.return_value.__enter__.return_value = container
            duration, segments, _, _, _ = decode_clip(io.BytesIO(b"\x00\x00\x00\x0cftypisom"))
        self.assertEqual(duration, 10_000)
        self.assertEqual(segments, [(0, 6500), (4000, 10_000), (8000, 10_000)])
        targets = video.call_args.args[2]
        self.assertEqual(targets[0], 0)
        self.assertIn(0.5, targets)
        self.assertIn(np.nextafter(6.5, 0), targets)
        self.assertLess(targets[-1], 10)

    def test_corrupt_media_and_missing_audio_are_actionable(self):
        with self.assertRaisesRegex(InvalidCapture, "valid MP4"):
            decode_clip(io.BytesIO(b"not an mp4"))
        with patch("analyzer.clips.av.open", create=True) as opened:
            opened.return_value.__enter__.return_value.streams = SimpleNamespace(video=[object()], audio=[])
            with self.assertRaisesRegex(InvalidCapture, "no audio track"):
                decode_clip(io.BytesIO(b"\x00\x00\x00\x0cftypisom"))


class ClipUploadTests(unittest.IsolatedAsyncioTestCase):
    async def report(self, replies):
        checker = SimpleNamespace(check_window=AsyncMock(side_effect=replies))
        request = SimpleNamespace(app=SimpleNamespace(state=SimpleNamespace(checker=checker)),
                                  receive=asyncio.Event().wait)
        segments = windows(10_000)
        labels = {time: str(time).encode() for start, end in segments for time in label_times(start, end)}
        decoded = (10_000, segments, np.zeros(10 * SAMPLE_RATE), labels, 0)
        with io.BytesIO(b"mp4") as data, patch("analyzer.clips.decode_clip", return_value=decoded), \
                patch("analyzer.clips.encode_window", return_value=b"opus") as encode:
            response = await analyze_upload(request, UploadFile(data, filename="clip.mp4", size=3))
        self.assertEqual(len(encode.call_args_list[0].args[0]), 6_500 * SAMPLE_RATE // 1000)
        times = label_times(*segments[0])
        checker.check_window.assert_any_await(audio=b"opus", start_frame=labels[times[0]], end_frame=labels[times[-1]],
                                              interior_frames=[labels[t] for t in times[1:-1]], wait=True)
        self.assertEqual(response.headers["cache-control"], "no-store")
        return response, json.loads(response.body)

    async def test_shared_findings_merge_only_the_same_overlapping_claim(self):
        warning = {"state": "warning", "transcript": "treats joint disease", "labelText": "Planty Life",
                   "source": {"url": "https://www.antifakenewscenter.com/"}}
        unknown = {"state": "unknown", "transcript": "treats joint disease", "labelText": "Other cream"}
        _, report = await self.report([warning, warning, unknown])
        self.assertEqual((report["durationMs"], report["checkedWindows"], report["totalWindows"]), (10_000, 3, 3))
        self.assertEqual([(item["state"], item["startMs"], item["endMs"]) for item in report["findings"]],
                         [("warning", 0, 10_000), ("unknown", 8000, 10_000)])

    async def test_overlapping_fragments_for_one_lot_merge_with_the_last_sampled_label(self):
        label = "SIDEGRA 100 mg LOT A665200"
        initial = assess("บนฉลากเขียนว่า", label, label)
        repeated = assess("ดูเลขรุ่นนี้ค่ะ", label + " (กล่อง)", label)
        other = "ALLERGIN SYRUP LOT L2511035"
        distinct = assess("ดูเลขรุ่นนี้ค่ะ", other, other)
        _, report = await self.report([initial, repeated, distinct])
        first, second = report["findings"]
        self.assertEqual((first["alertLot"], first["startMs"], first["endMs"]), ("A665200", 0, 10_000))
        self.assertEqual(first["transcript"], initial["transcript"])
        self.assertEqual(first["labelText"], repeated["labelText"])
        self.assertEqual((second["alertLot"], second["startMs"]), ("L2511035", 8000))

    async def test_different_spoken_claims_about_one_product_remain_separate(self):
        first = assess("ครีมนี้รักษาโรคข้อ", "Planty Life", "Planty Life")
        second = assess("ผลิตภัณฑ์นี้รักษาโรคกระดูก", "Planty Life", "Planty Life")
        _, report = await self.report([first, second, {"state": "quiet"}])
        self.assertEqual([item["transcript"] for item in report["findings"]], [first["transcript"], second["transcript"]])

    async def test_quiet_clip_and_partial_failure_have_distinct_reports(self):
        quiet = {"state": "quiet"}
        _, complete = await self.report([quiet, quiet, quiet])
        self.assertEqual((complete["checkedWindows"], complete["findings"]), (3, []))
        response, incomplete = await self.report([quiet, HTTPException(429, "Busy", headers={"Retry-After": "1"})])
        self.assertEqual(response.status_code, 429)
        self.assertEqual(response.headers["retry-after"], "1")
        self.assertEqual(incomplete["checkedWindows"], 1)
        self.assertEqual(incomplete["error"], {"startMs": 4000, "endMs": 10_000, "detail": "Busy"})

    async def test_empty_and_oversized_files_are_rejected_before_decoding(self):
        for size, expected in [(0, 422), (MAX_CLIP_BYTES + 1, 413)]:
            with self.subTest(size=size), self.assertRaises(HTTPException) as caught:
                await analyze_upload(None, UploadFile(io.BytesIO(), size=size))
            self.assertEqual(caught.exception.status_code, expected)


class ClipProgressTests(unittest.IsolatedAsyncioTestCase):
    async def test_progress_counts_checked_windows_and_is_cleared(self):
        from analyzer.clips import PROGRESS, clip_progress
        seen = []

        async def check_window(**_):
            seen.append(dict(await clip_progress("job-1")))
            return {"state": "quiet"}

        checker = SimpleNamespace(check_window=check_window)
        request = SimpleNamespace(app=SimpleNamespace(state=SimpleNamespace(checker=checker)),
                                  receive=asyncio.Event().wait)
        segments = windows(10_000)
        labels = {time: b"jpeg" for start, end in segments for time in label_times(start, end)}
        decoded = (10_000, segments, np.zeros(10 * SAMPLE_RATE), labels, 0)
        with io.BytesIO(b"mp4") as data, patch("analyzer.clips.decode_clip", return_value=decoded), \
                patch("analyzer.clips.encode_window", return_value=b"opus"):
            await analyze_upload(request, UploadFile(data, filename="clip.mp4", size=3), job="job-1")
        self.assertEqual([(s["phase"], s["checked"], s["total"]) for s in seen],
                         [("checking", 0, 3), ("checking", 1, 3), ("checking", 2, 3)])
        self.assertNotIn("job-1", PROGRESS)
        self.assertEqual(await clip_progress("job-1"), {"phase": "waiting"})


class ClipFdaLookupTests(unittest.TestCase):
    def test_visible_food_serial_is_looked_up_once_with_a_clear_title(self):
        from analyzer.clips import look_up_clip_product
        recognizer = SimpleNamespace(read_label=lambda jpeg: jpeg.decode(), read_thai_text=lambda jpeg: "")
        segments = windows(10_000)
        labels = {time: (b"Vistra Magnesium Bisglycinate\n13-1-00449-5-0241" if time >= 4 else b"Sale today")
                  for start, end in segments for time in label_times(start, end)}
        passages = [(start, end, {"state": "quiet", "transcript": ""}) for start, end in segments]
        asked = []
        record = {"status": "record", "source": {"url": "https://porta.fda.moph.go.th/x"},
                  "detailTh": "ทะเบียน", "detailEn": "Thai FDA record lists Vistra",
                  "record": {"number": "13-1-00449-5-0241", "nameEn": "Vistra Magnesium Bisglycinate"}}
        with patch("analyzer.clips.check_live_sources", side_effect=lambda query: asked.append(query) or record):
            start, end, result = look_up_clip_product(recognizer, passages, labels)
        self.assertEqual(asked, ["13-1-00449-5-0241"])
        self.assertEqual((start, end), (4000, 10_000))
        self.assertEqual((result["state"], result["titleEn"], result["sourceStatus"]),
                         ("unknown", "Found in the Thai FDA register", "record"))

    def test_nothing_identifiable_is_never_sent(self):
        from analyzer.clips import look_up_clip_product
        recognizer = SimpleNamespace(read_label=lambda jpeg: "Free shipping today")
        labels = {time: b"x" for time in label_times(0, 6500)}
        with patch("analyzer.clips.check_live_sources", side_effect=AssertionError("must not look up")):
            self.assertIsNone(look_up_clip_product(recognizer, [(0, 6500, {"state": "quiet", "transcript": ""})], labels))


    def test_products_with_reviewed_records_are_not_searched_again(self):
        from analyzer.clips import look_up_clip_product
        recognizer = SimpleNamespace(read_label=lambda jpeg: "Planty Life Body Cream")
        labels = {time: b"x" for time in label_times(0, 6500)}
        with patch("analyzer.clips.check_live_sources", side_effect=AssertionError("must not look up")):
            self.assertIsNone(look_up_clip_product(recognizer, [(0, 6500, {"state": "quiet", "transcript": ""})], labels))
