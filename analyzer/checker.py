"""The shared single-window service for live tabs and uploaded clips."""

import asyncio
import logging

from fastapi import HTTPException

from .evidence import assess
from .printed_label import compare_neighbors
from .recognition import InvalidCapture, verify_frame


MAX_AUDIO = 6 * 1024 * 1024
MAX_FRAME = 2 * 1024 * 1024


def busy_error():
    return HTTPException(429, "The previous segment is still being checked.", headers={"Retry-After": "1"})


class WindowChecker:
    def __init__(self, recognizer, wait_timeout=30.0):
        self.recognizer = recognizer
        self.wait_timeout = wait_timeout
        self._slot = asyncio.Semaphore(1)

    async def check_window(self, *, audio: bytes, start_frame: bytes, end_frame: bytes, interior_frames=(),
                           wait: bool = True):
        """Check one window, with additional in-passage label evidence for uploaded clips."""
        if len(audio) > MAX_AUDIO or any(len(frame) > MAX_FRAME for frame in (start_frame, *interior_frames, end_frame)):
            raise HTTPException(413, "Audio or image exceeds the per-segment size limit.")
        return await self._run(self._analyze, audio, start_frame, end_frame, interior_frames, wait=wait)

    async def compare_printed_labels(self, anchor, neighbors, cache):
        # Uploaded frames are already decoded JPEGs. Each call uses the same worker as
        # live speech and releases it between anchors, including when the viewer disconnects.
        return await self._run(compare_neighbors, anchor, neighbors, self.recognizer.read_label, cache, wait=True)

    async def _run(self, method, *args, wait):
        if not wait and self._slot.locked():
            raise busy_error()
        try:
            async with asyncio.timeout(self.wait_timeout):
                await self._slot.acquire()
        except TimeoutError:
            raise busy_error() from None

        # A disconnected client can't stop an inference thread. The worker's
        # completion owns the slot so the next request never overlaps that thread.
        try:
            work = asyncio.get_running_loop().run_in_executor(None, method, *args)
        except BaseException:
            self._slot.release()
            raise
        work.add_done_callback(self._finished)
        return await asyncio.shield(work)

    def _analyze(self, audio, start_frame, end_frame, interior_frames):
        try:
            transcript, label, start_label = self.recognizer.recognize(audio, end_frame, start_frame)
            finding = assess(transcript, label, start_label)
            if finding["state"] in ("warning", "match"):
                # The end label supplies the record details. Every additional
                # sample must independently support the same product identity.
                seen = {start_frame, end_frame}
                for frame in interior_frames:
                    if frame in seen:
                        continue
                    seen.add(frame)
                    verify_frame(frame)
                    observation = assess(transcript, label, self.recognizer.read_label(frame))
                    if observation["state"] != finding["state"]:
                        return observation
            return finding
        except InvalidCapture as exc:
            raise HTTPException(422, str(exc)) from exc
        except Exception as exc:
            logging.error("Recognition unavailable (%s)", type(exc).__name__)
            raise HTTPException(503, "Local recognition failed. Check the analyzer terminal and retry.") from exc

    def _finished(self, work):
        self._slot.release()
        if not work.cancelled():
            work.exception()  # Observe errors even if the requesting client has gone away.

    async def close(self):
        async with self._slot:
            self.recognizer.work.cleanup()
