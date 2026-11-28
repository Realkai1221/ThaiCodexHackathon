import io
import unittest
from unittest.mock import Mock

import av
from PIL import Image

from analyzer.checker import WindowChecker
from analyzer.clips import decode_labels, label_times


PLANTY = "Planty Life"
SARA = "SARA Paracetamol 500 mg 1A 821/43"
TREATMENT = "ครีมนี้ใช้รักษาข้ออักเสบได้ค่ะ"
INGREDIENT = "พาราเซตามอล 500 มิลลิกรัม"


def read_test_label(jpeg):
    # Test cards encode the three possible OCR observations as solid colors.
    with Image.open(io.BytesIO(jpeg)) as frame:
        red, green, blue = frame.getpixel((10, 10))
    if red > max(green, blue):
        return PLANTY
    if green > max(red, blue):
        return SARA
    return ""


def passage_frames(colors, start_ms=0, end_ms=6500):
    movie = io.BytesIO()
    with av.open(movie, mode="w", format="mp4") as container:
        stream = container.add_stream("libx264", rate=2)
        stream.width = stream.height = 32
        stream.pix_fmt = "yuv420p"
        for color in colors:
            frame = av.VideoFrame.from_image(Image.new("RGB", (32, 32), color))
            container.mux(stream.encode(frame))
        container.mux(stream.encode())
    movie.seek(0)
    times = label_times(start_ms, end_ms)
    with av.open(movie, mode="r") as container:
        frames = decode_labels(container, container.streams.video[0], times, 0)
    return [frames[time] for time in times]


class ClipContinuityTests(unittest.IsolatedAsyncioTestCase):
    async def check_passage(self, frames, transcript):
        recognizer = Mock()
        recognizer.read_label.side_effect = read_test_label
        recognizer.recognize.return_value = transcript, read_test_label(frames[-1]), read_test_label(frames[0])
        checker = WindowChecker(recognizer)
        return await checker.check_window(audio=b"spoken claim", start_frame=frames[0], end_frame=frames[-1],
                                          interior_frames=frames[1:-1])

    async def test_returning_label_cannot_identify_an_obscured_or_different_product(self):
        for original, interruption, transcript in [("red", "blue", TREATMENT), ("red", "green", TREATMENT),
                                                    ("green", "red", INGREDIENT)]:
            with self.subTest(original=original, interruption=interruption):
                frames = passage_frames([original] + [interruption] * 9 + [original] * 6)
                result = await self.check_passage(frames, transcript)
                self.assertEqual(result["state"], "unknown")
                self.assertIsNone(result["source"])

    async def test_cut_at_end_and_next_passage_start_use_their_own_products(self):
        # Even with visibly different shades, the first 13 frames identify the same product.
        colors = ["red", "darkred"] * 6 + ["red"] + ["green"] * 3
        planty = await self.check_passage(passage_frames(colors), TREATMENT)
        sara = await self.check_passage(passage_frames(colors, 6500, 8000), INGREDIENT)
        self.assertEqual(planty["state"], "warning")
        self.assertEqual(sara["state"], "match")
