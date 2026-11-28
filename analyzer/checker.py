"""The shared single-window service for live tabs and uploaded clips."""

import asyncio
import logging

from fastapi import HTTPException

from .evidence import assess
from .recognition import InvalidCapture


MAX_AUDIO = 6 * 1024 * 1024
MAX_FRAME = 2 * 1024 * 1024


def busy_error():
    return HTTPException(429, "The previous segment is still being checked.", headers={"Retry-After": "1"})


class WindowChecker:
    def __init__(self, recognizer, wait_timeout=30.0):
        self.recognizer = recognizer
        self.wait_timeout = wait_timeout
        self._slot = asyncio.Semaphore(1)

    async def check_window(self, *, audio: bytes, start_frame: bytes, end_frame: bytes, wait: bool = True):
        """Check WebM/Opus audio with JPEGs in chronological order. Clip callers wait up to 30 s."""
        if len(audio) > MAX_AUDIO or max(len(start_frame), len(end_frame)) > MAX_FRAME:
            raise HTTPException(413, "Audio or image exceeds the per-segment size limit.")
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
            work = asyncio.get_running_loop().run_in_executor(None, self._analyze, audio, start_frame, end_frame)
        except BaseException:
            self._slot.release()
            raise
        work.add_done_callback(self._finished)
        return await asyncio.shield(work)

    def _analyze(self, audio, start_frame, end_frame):
        try:
            transcript, label, start_label = self.recognizer.recognize(audio, end_frame, start_frame)
            return assess(transcript, label, start_label)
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
