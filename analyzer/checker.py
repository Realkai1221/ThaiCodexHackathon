"""The shared single-window service for live tabs and uploaded clips."""

import asyncio
import hashlib
import logging
import re
import time
from functools import partial

from fastapi import HTTPException

from .evidence import assess, normalise
from .live_review import review_live_product, source_busy
from .printed_claim import has_printed_planty, printed_planty_warning, same_printed_claim
from .printed_label import compare_neighbors, label_review, printed_fields
from .recognition import InvalidCapture, verify_frame


MAX_AUDIO = 6 * 1024 * 1024
MAX_FRAME = 2 * 1024 * 1024
# These hints only decide whether to run Thai OCR. They cannot issue a warning.
CREAM_HINT = re.compile(r"\bplanty\b|\bbody[\s-]*cream\b|แพลนตี้|บอดี้ครีม|ครีมบำรุงผิว")


def busy_error():
    return HTTPException(429, "The previous segment is still being checked.", headers={"Retry-After": "1"})


class WindowChecker:
    def __init__(self, recognizer, wait_timeout=30.0):
        self.recognizer = recognizer
        self.wait_timeout = wait_timeout
        self._slot = asyncio.Semaphore(1)
        # Printed-only passes launch independent OCR processes. They must not
        # occupy the speech model while the next live audio window arrives.
        self._printed_slot = asyncio.Semaphore(1)
        self._source_slot = asyncio.Semaphore(1)
        self._last_printed_label = None

    async def check_window(self, *, audio: bytes, start_frame: bytes, end_frame: bytes, interior_frames=(),
                           wait: bool = True, mixed_scene: bool = False, live_sources: bool = False):
        """Check one window, with additional in-passage label evidence for uploaded clips."""
        if len(audio) > MAX_AUDIO or any(len(frame) > MAX_FRAME for frame in (start_frame, *interior_frames, end_frame)):
            raise HTTPException(413, "Audio or image exceeds the per-segment size limit.")
        if live_sources and not mixed_scene and not interior_frames:
            reviewed, observed = await self._run(self.recognizer.recognize_live, audio, end_frame, start_frame, wait=wait)
            finding = assess(*reviewed)
            if finding["state"] in ("match", "warning") or finding.get("claimReview"):
                return finding
            # HTTP lookups use a separate bounded worker so a slow official
            # site cannot occupy Whisper or prevent an uploaded clip analysis.
            if self._source_slot.locked():
                return review_live_product(finding, observed, lookup=source_busy)
            return await self._run(review_live_product, finding, observed, wait=False, slot=self._source_slot)
        return await self._run(self._analyze, audio, start_frame, end_frame, interior_frames, mixed_scene, wait=wait)

    async def check_printed_claim(self, start_frame, end_frame):
        if len(start_frame) > MAX_FRAME or len(end_frame) > MAX_FRAME:
            raise HTTPException(413, "Image exceeds the per-frame size limit.")
        return await self._run(self._printed_claim, start_frame, end_frame, wait=False, slot=self._printed_slot)

    def _printed_claim(self, start_frame, end_frame):
        verify_frame(end_frame)
        if end_frame == start_frame:
            return None
        verify_frame(start_frame)
        def possible_planty(label):
            return has_printed_planty(label) or CREAM_HINT.search(normalise(label))

        end_label = self.recognizer.read_label(end_frame)
        printed = printed_fields(end_label)
        if not printed and not possible_planty(end_label):
            return None
        if printed:
            now = time.monotonic()
            previous = self._last_printed_label
            # Overlapping pairs share an actual image. Reuse its prior independent
            # positive read for one second without retaining pixels or OCR text.
            self._last_printed_label = (hashlib.sha256(end_frame).digest(), now)
            confirmed = previous and now - previous[1] <= 1 and previous[0] == hashlib.sha256(start_frame).digest()
            if not confirmed and not printed_fields(self.recognizer.read_label(start_frame)):
                return None
            return {**label_review(printed), "state": "match", "scope": "printed-label",
                    "printedQuote": printed, "transcript": ""}
        start_label = self.recognizer.read_label(start_frame)
        if not possible_planty(start_label):
            return None
        labels = (end_label, start_label)
        frames = (end_frame, start_frame)
        readings = [label + "\n" + self.recognizer.read_thai_text(frame) for label, frame in zip(labels, frames)]
        if not same_printed_claim(*readings):
            return None
        for idx, (reading, frame) in enumerate(zip(readings, frames)):
            if not has_printed_planty(reading):
                logo = self.recognizer.read_logo(frame)
                if not has_printed_planty(logo):
                    return None
                readings[idx] = reading + "\n" + logo
        end_text, start_text = readings
        return printed_planty_warning(start_text, end_text, distinct_frames=True)

    async def compare_printed_labels(self, anchor, neighbors, cache):
        # Uploaded frames are already decoded JPEGs. Each call uses the same worker as
        # live speech and releases it between anchors, including when the viewer disconnects.
        return await self._run(compare_neighbors, anchor, neighbors, self.recognizer.read_label, cache, wait=True)

    async def _run(self, method, *args, wait, slot=None):
        if slot is None:
            slot = self._slot
        if not wait and slot.locked():
            raise busy_error()
        try:
            async with asyncio.timeout(self.wait_timeout):
                await slot.acquire()
        except TimeoutError:
            raise busy_error() from None

        # A disconnected client can't stop an inference thread. The worker's
        # completion owns the slot so the next request never overlaps that thread.
        try:
            work = asyncio.get_running_loop().run_in_executor(None, method, *args)
        except BaseException:
            slot.release()
            raise
        work.add_done_callback(partial(self._finished, slot))
        try:
            return await asyncio.shield(work)
        except InvalidCapture as exc:
            raise HTTPException(422, str(exc)) from exc
        except Exception as exc:
            logging.error("Recognition unavailable (%s)", type(exc).__name__)
            raise HTTPException(503, "Local recognition failed. Check the analyzer terminal and retry.") from exc

    def _analyze(self, audio, start_frame, end_frame, interior_frames, mixed_scene):
        transcript, label, start_label = self.recognizer.recognize(audio, end_frame, start_frame)
        finding = assess(transcript, label, start_label, mixed_scene=mixed_scene)
        if mixed_scene:
            return finding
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

    @staticmethod
    def _finished(slot, work):
        slot.release()
        if not work.cancelled():
            work.exception()  # Observe errors even if the requesting client has gone away.

    async def close(self):
        async with self._slot, self._printed_slot, self._source_slot:
            self.recognizer.work.cleanup()
