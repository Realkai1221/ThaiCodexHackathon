"""Analyze an uploaded MP4 with the same recognizer and evidence as tab capture."""

import io
import logging
import math
from fractions import Fraction
from itertools import chain

import av
import numpy as np
from anyio import create_task_group
from fastapi import APIRouter, HTTPException, Request, UploadFile
from fastapi.responses import JSONResponse, Response
from PIL import Image
from starlette.concurrency import run_in_threadpool

from .evidence import SARA_RECORD, normalise
from .recognition import InvalidCapture
from .upload_integration import CLIP_PATH, MAX_CLIP_BYTES


router = APIRouter()
MAX_DURATION_MS = 60_000
MAX_PIXELS = 4096 * 2304
SAMPLE_RATE = 48_000
WINDOW_MS = 6_500
STRIDE_MS = 4_000
LABEL_INTERVAL_MS = 500


def windows(duration_ms):
    return [(start, min(start + WINDOW_MS, duration_ms)) for start in range(0, duration_ms, STRIDE_MS)]


def label_times(start_ms, end_ms):
    """Sample the displayed labels throughout the half-open audio interval."""
    times = [ms / 1000 for ms in range(start_ms, end_ms, LABEL_INTERVAL_MS)]
    times.append(math.nextafter(end_ms / 1000, -math.inf))
    return times


def check_track_end(stream, decoded_end, kind):
    """A fast-start MP4 can report its full duration even when media is missing."""
    if getattr(stream, "duration", None) is None or stream.time_base is None:
        return decoded_end
    declared_end = float(((stream.start_time or 0) + stream.duration) * stream.time_base)
    # Allow AAC padding and rounding between track timescales.
    if decoded_end + 0.05 < declared_end:
        raise InvalidCapture(f"The MP4 is incomplete: the {kind} track ends early. "
                             "Download or export the complete clip and try again.")
    return declared_end


def decode_audio(container, stream, origin, duration):
    audio = np.zeros(math.ceil(duration * SAMPLE_RATE), dtype=np.int16)
    resampler = av.AudioResampler(format="s16", layout="mono", rate=SAMPLE_RATE)
    cursor = 0
    has_samples = False
    for decoded in chain(container.decode(stream), (None,)):
        for frame in resampler.resample(decoded):
            values = frame.to_ndarray().ravel()
            start = cursor if frame.time is None else round((frame.time - origin) * SAMPLE_RATE)
            cursor = start + len(values)
            left = max(0, start)
            right = min(len(audio), cursor)
            if right > left:
                audio[left:right] = values[left - start:right - start]
                has_samples = True
    if not has_samples:
        raise InvalidCapture("The MP4 has no decodable audio samples.")
    check_track_end(stream, origin + cursor / SAMPLE_RATE, "audio")
    return audio


def frame_jpeg(frame):
    if frame is None:
        image = Image.new("RGB", (32, 32))
    else:
        scale = min(1, 1280 / max(frame.width, frame.height))
        image = frame.reformat(width=max(1, round(frame.width * scale)),
                               height=max(1, round(frame.height * scale)), format="rgb24").to_image()
    jpeg = io.BytesIO()
    image.save(jpeg, format="JPEG", quality=85)
    return jpeg.getvalue()


def decode_labels(container, stream, targets, origin):
    """Sample the frame displayed at each boundary in presentation time."""
    labels = {}
    target_index = 0
    previous = None
    previous_time = last_time = None
    frame_count = 0
    for frame in container.decode(stream):
        if frame.time is None:
            continue
        if frame.width * frame.height > MAX_PIXELS:
            raise InvalidCapture("Use video no larger than 4096 × 2304 pixels.")
        time = frame.time - origin
        if target_index < len(targets) and targets[target_index] < time:
            jpeg = frame_jpeg(previous)
            while target_index < len(targets) and targets[target_index] < time:
                labels[targets[target_index]] = jpeg
                target_index += 1
        previous_time = last_time
        previous, last_time = frame, time
        frame_count += 1
    if previous is None:
        raise InvalidCapture("The MP4 has no decodable video frames.")

    # An audio track can outlast the video track. Avoid attaching its claims to an old label.
    if getattr(previous, "duration", 0) and previous.time_base is not None:
        frame_span = float(previous.duration * previous.time_base)
    elif frame_count == getattr(stream, "frames", None) and stream.duration is not None:
        # Some decoders omit frame durations. Once every declared frame has arrived,
        # its final picture may legitimately be held until the end of the track.
        frame_span = float(((stream.start_time or 0) + stream.duration) * stream.time_base) - previous.time
    else:
        frame_span = last_time - previous_time if previous_time is not None else 0
    video_end = check_track_end(stream, previous.time + frame_span, "video") - origin
    last_jpeg, blank = frame_jpeg(previous), frame_jpeg(None)
    for target in targets[target_index:]:
        labels[target] = last_jpeg if target < video_end else blank
    return labels


def decode_clip(file):
    # Force the MP4 demuxer and keep external media references disabled.
    options = {"enable_drefs": "0"}
    if file.read(8)[4:] != b"ftyp":
        raise InvalidCapture("Choose a valid MP4 file.")
    file.seek(0)
    try:
        with av.open(file, mode="r", format="mov", options=options) as container:
            if not container.streams.video:
                raise InvalidCapture("Export the MP4 with a playable video track and try again.")
            if not container.streams.audio:
                raise InvalidCapture("This MP4 has no audio track. Export it with sound and try again.")
            if container.metadata.get("major_brand", "").strip() == "qt":
                raise InvalidCapture("Export the clip as MP4 instead of QuickTime MOV.")
            duration = (container.duration or 0) / av.time_base
            duration_ms = round(duration * 1000)
            if duration_ms < 1 or duration > MAX_DURATION_MS / 1000:
                raise InvalidCapture("Use an MP4 with a duration of up to 60 seconds.")
            origin = (container.start_time or 0) / av.time_base
            samples = decode_audio(container, container.streams.audio[0], origin, duration)

        segments = windows(duration_ms)
        targets = sorted({time for start, end in segments for time in label_times(start, end)})
        file.seek(0)
        with av.open(file, mode="r", format="mov", options=options) as container:
            video = container.streams.video[0]
            if video.codec_context.width * video.codec_context.height > MAX_PIXELS:
                raise InvalidCapture("Use video no larger than 4096 × 2304 pixels.")
            labels = decode_labels(container, video, targets, origin)
    except av.error.FFmpegError as exc:
        raise InvalidCapture("The MP4 could not be decoded. Try exporting it again.") from exc
    return duration_ms, segments, samples, labels


def encode_window(samples):
    output = io.BytesIO()
    with av.open(output, mode="w", format="webm") as webm:
        stream = webm.add_stream("libopus", rate=SAMPLE_RATE)
        stream.layout = "mono"
        stream.bit_rate = 32_000
        block = SAMPLE_RATE // 2
        for offset in range(0, len(samples), block):
            frame = av.AudioFrame.from_ndarray(samples[None, offset:offset + block], format="s16", layout="mono")
            frame.sample_rate = SAMPLE_RATE
            frame.time_base = Fraction(1, SAMPLE_RATE)
            frame.pts = offset
            webm.mux(stream.encode(frame))
        webm.mux(stream.encode())
    return output.getvalue()


def finding_key(finding):
    source = finding.get("source") or {}
    product = source.get("url") or "".join(normalise(finding.get("labelText", "")).split())
    if finding.get("alertLot"):
        # The lot alert is about the label. Overlapping audio can contain different words.
        return finding["state"], product, "lot", finding["alertLot"]
    claim = "".join(normalise(finding.get("transcript", "")).split()).strip(".!。！")
    return finding["state"], product, claim


async def compare_upload_frames(checker, duration_ms, labels):
    compare = getattr(checker, "compare_printed_labels", None)
    if compare is None:
        return None
    cache = {}
    # Probe the whole-second frames. Verify an exact reading against a neighboring
    # half-second sample before reporting it. Reuse each image's OCR within this clip.
    for time in range(0, duration_ms, 2 * LABEL_INTERVAL_MS):
        anchor = (time, labels[time / 1000])
        neighbors = [(other, labels[other / 1000]) for other in (time - LABEL_INTERVAL_MS, time + LABEL_INTERVAL_MS)
                     if 0 <= other < duration_ms]
        if neighbors:
            result = await compare(anchor, neighbors, cache)
            if isinstance(result, dict):
                return result
    return None


async def cancel_on_disconnect(request, scope):
    # FastAPI has already read the multipart body, so only this listener needs receive().
    while True:
        message = await request.receive()
        if message["type"] == "http.disconnect":
            scope.cancel()
            return


@router.post(CLIP_PATH)
async def analyze_upload(request: Request, video: UploadFile):
    if not video.size:
        raise HTTPException(422, "Choose a non-empty MP4 in the video field.")
    if video.size > MAX_CLIP_BYTES:
        raise HTTPException(413, "Use an MP4 of up to 50 MiB.")
    try:
        duration_ms, segments, samples, labels = await run_in_threadpool(decode_clip, video.file)
    except InvalidCapture as exc:
        raise HTTPException(422, str(exc)) from exc

    async with create_task_group() as tasks:
        tasks.start_soon(cancel_on_disconnect, request, tasks.cancel_scope)
        response = await check_clip_windows(request.app.state.checker, duration_ms, segments, samples, labels)
        tasks.cancel_scope.cancel()  # Stop listening once the report is ready.
        return response
    return Response(status_code=499)  # Client closed the request.


async def check_clip_windows(checker, duration_ms, segments, samples, labels):
    report = {"durationMs": duration_ms, "checkedWindows": 0, "totalWindows": len(segments), "findings": []}
    findings = report["findings"]
    headers = {"Cache-Control": "no-store"}
    for start, end in segments:
        left = start * SAMPLE_RATE // 1000
        right = end * SAMPLE_RATE // 1000
        try:
            audio = await run_in_threadpool(encode_window, samples[left:right])
            frames = [labels[time] for time in label_times(start, end)]
            finding = await checker.check_window(audio=audio, start_frame=frames[0], end_frame=frames[-1],
                                                 interior_frames=frames[1:-1], wait=True)
        except (HTTPException, av.error.FFmpegError, ValueError) as exc:
            if isinstance(exc, HTTPException):
                code, detail = exc.status_code, str(exc.detail)
                headers.update(exc.headers or {})
            else:
                logging.error("Clip window encoding failed (%s)", type(exc).__name__)
                code, detail = 503, "The analyzer could not prepare audio for this passage. Try again."
            report["error"] = {"startMs": start, "endMs": end, "detail": detail}
            return JSONResponse(report, status_code=code, headers=headers)

        report["checkedWindows"] += 1
        if finding["state"] == "quiet":
            continue
        if findings and start < findings[-1]["endMs"] and finding_key(finding) == finding_key(findings[-1]):
            findings[-1]["endMs"] = end
            if finding.get("alertLot"):
                findings[-1]["labelText"] = finding["labelText"]
        else:
            findings.append({**finding, "startMs": start, "endMs": end})
    if not any(item["state"] == "match" and (item.get("source") or {}).get("url") == SARA_RECORD["url"]
               for item in findings):
        try:
            comparison = await compare_upload_frames(checker, duration_ms, labels)
        except Exception as exc:
            # The spoken pass completed, but an unreadable frame or unavailable OCR
            # must not turn an incomplete visual check into an apparently full report.
            logging.error("Printed-label comparison unavailable (%s)", type(exc).__name__)
            report["error"] = {"startMs": 0, "endMs": duration_ms, "detail": "Printed-label comparison unavailable. Try again."}
            code = exc.status_code if isinstance(exc, HTTPException) else 503
            return JSONResponse(report, status_code=code, headers=headers)
        if comparison:
            report["screenComparisons"] = [comparison]
    return JSONResponse(report, headers=headers)
