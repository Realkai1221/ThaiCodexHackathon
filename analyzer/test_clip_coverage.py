import io
import tempfile
import unittest
from fractions import Fraction
from pathlib import Path

import av
import numpy as np

from analyzer.clips import SAMPLE_RATE, decode_clip
from analyzer.recognition import InvalidCapture


def write_mp4(path, video_seconds, audio_seconds, video_rate=2):
    # Fast-start MP4s put durations before the media, as do many downloadable clips.
    with av.open(str(path), "w", options={"movflags": "+faststart"}) as output:
        video = output.add_stream("libx264", rate=video_rate)
        video.width = video.height = 32
        video.pix_fmt = "yuv420p"
        video.options = {"bf": "0"}
        audio = output.add_stream("aac", rate=SAMPLE_RATE)
        audio.layout = "mono"
        samples = np.zeros((1, SAMPLE_RATE // 2), dtype=np.int16)
        pixels = np.zeros((32, 32, 3), dtype=np.uint8)
        for half_second in range(2 * max(video_seconds, audio_seconds)):
            if half_second < 2 * video_seconds and half_second % (2 / video_rate) == 0:
                output.mux(video.encode(av.VideoFrame.from_ndarray(pixels, format="rgb24")))
            if half_second < 2 * audio_seconds:
                frame = av.AudioFrame.from_ndarray(samples, format="s16", layout="mono")
                frame.sample_rate = SAMPLE_RATE
                output.mux(audio.encode(frame))
        output.mux(video.encode())
        output.mux(audio.encode())


class CoverageTests(unittest.TestCase):
    def test_long_video_is_checked_one_minute_from_the_requested_start(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "stream.mp4"
            write_mp4(path, video_seconds=75, audio_seconds=75)
            for requested, offset in [(0, 0), (5_000, 5_000), (30_000, 15_000), (10 ** 9, 15_000)]:
                with self.subTest(start=requested), path.open("rb") as movie:
                    duration, segments, samples, labels, start = decode_clip(movie, requested)
                self.assertEqual((duration, len(segments)), (60_000, 15))
                self.assertAlmostEqual(start, offset, delta=50)  # AAC padding lengthens the file slightly.
                self.assertEqual(len(samples), 60 * SAMPLE_RATE)
                self.assertLess(max(labels), 60)

    def test_truncation_after_shorter_track_ends(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "download.mp4"
            for track, video_seconds, audio_seconds in [("audio", 2, 8), ("video", 8, 2)]:
                with self.subTest(track=track):
                    write_mp4(path, video_seconds, audio_seconds)
                    with path.open("rb") as complete:
                        duration, *_ = decode_clip(complete)
                    self.assertGreaterEqual(duration, 8000)
                    # Remove media at a packet boundary. The header still promises eight seconds.
                    with av.open(str(path)) as movie:
                        cut = next(packet.pos for packet in movie.demux()
                                   if packet.pos is not None and packet.pts is not None
                                   and packet.pts * packet.time_base >= 4)
                    with self.assertRaisesRegex(InvalidCapture, f"incomplete.*{track} track"):
                        decode_clip(io.BytesIO(path.read_bytes()[:cut]))

    def test_single_held_picture_has_its_full_presentation_duration(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "still-label.mp4"
            write_mp4(path, video_seconds=4, audio_seconds=1, video_rate=Fraction(1, 4))
            with path.open("rb") as movie:
                duration, *_ = decode_clip(movie)
            self.assertEqual(duration, 4000)
