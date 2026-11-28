"""Analyze an uploaded MP4 with the same recognizer and evidence as tab capture."""

import io
import logging
import math
from fractions import Fraction
from itertools import chain

import av
import numpy as np
from fastapi import APIRouter, HTTPException, Request, UploadFile
from fastapi.responses import JSONResponse
from PIL import Image
from starlette.concurrency import run_in_threadpool

from .evidence import normalise
from .recognition import InvalidCapture
from .upload_integration import CLIP_PATH, MAX_CLIP_BYTES


router = APIRouter()
MAX_DURATION_MS = 60_000
MAX_PIXELS = 4096 * 2304
SAMPLE_RATE = 48_000
WINDOW_MS = 6_500
STRIDE_MS = 4_000


def windows(duration_ms):
    return [(start, min(start + WINDOW_MS, duration_ms)) for start in range(0, duration_ms, STRIDE_MS)]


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
    last_time = None
    for frame in container.decode(stream):
        if frame.time is None:
            continue
        if frame.width * frame.height > MAX_PIXELS:
            raise InvalidCapture("Use video no larger than 4096 × 2304 pixels.")
        time = frame.time - origin
        if targets[target_index] < time:
            visible = previous
            if visible is None and time <= 0.15:
                visible = frame
            jpeg = frame_jpeg(visible)
            while target_index < len(targets) and targets[target_index] < time:
                labels[targets[target_index]] = jpeg
                target_index += 1
            if target_index == len(targets):
                return labels
        previous, last_time = frame, time
    if previous is None:
        raise InvalidCapture("The MP4 has no decodable video frames.")

    # An audio track can outlast the video track. Avoid attaching its claims to an old label.
    video_end = last_time + 0.15
    if stream.duration is not None and stream.time_base is not None:
        video_end = max(video_end, float(((stream.start_time or 0) + stream.duration) * stream.time_base) - origin)
    last_jpeg, blank = frame_jpeg(previous), frame_jpeg(None)
    for target in targets[target_index:]:
        labels[target] = last_jpeg if target <= video_end else blank
    return labels


def decode_clip(file):
    # Force the MP4 demuxer and keep external media references disabled.
    options = {"enable_drefs": "0"}
    if file.read(8)[4:] != b"ftyp":
        raise InvalidCapture("Choose a valid MP4 file.")
    file.seek(0)
    try:
        with av.open(file, format="mov", options=options) as container:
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
        targets = sorted({time / 1000 for segment in segments for time in segment})
        file.seek(0)
        with av.open(file, format="mov", options=options) as container:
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
    claim = "".join(normalise(finding.get("transcript", "")).split()).strip(".!。！")
    return finding["state"], product, claim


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

    report = {"durationMs": duration_ms, "checkedWindows": 0, "totalWindows": len(segments), "findings": []}
    findings = report["findings"]
    checker = request.app.state.checker
    headers = {"Cache-Control": "no-store"}
    for start, end in segments:
        left = start * SAMPLE_RATE // 1000
        right = end * SAMPLE_RATE // 1000
        try:
            audio = await run_in_threadpool(encode_window, samples[left:right])
            finding = await checker.check_window(audio=audio, start_frame=labels[start / 1000],
                                                 end_frame=labels[end / 1000], wait=True)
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
        else:
            findings.append({**finding, "startMs": start, "endMs": end})
    return JSONResponse(report, headers=headers)
