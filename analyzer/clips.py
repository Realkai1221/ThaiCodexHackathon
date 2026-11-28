"""Analyze an uploaded MP4 with the same recognizer and evidence as tab capture."""

import io
import logging
import math
from fractions import Fraction
from itertools import chain

import av
import numpy as np
from anyio import create_task_group
from typing import Annotated

from fastapi import APIRouter, Form, HTTPException, Request, UploadFile
from fastapi.responses import JSONResponse, Response
from PIL import Image
from starlette.concurrency import run_in_threadpool

from .evidence import LOT_BRAND, PLANTY_NAME, SARA_NAME, SARA_RECORD, normalise
from .live_review import review_live_product
from .live_sources import check_live_sources
from .recognition import InvalidCapture
from .upload_integration import CLIP_PATH, MAX_CLIP_BYTES


router = APIRouter()
MAX_DURATION_MS = 60_000
MAX_PIXELS = 4096 * 2304
SAMPLE_RATE = 48_000
WINDOW_MS = 6_500
STRIDE_MS = 4_000
LABEL_INTERVAL_MS = 500
PROGRESS_PATH = "/api/clips/progress"
PROGRESS = {}  # Job id from the page -> phase and windows checked, while that clip is checked.
LOOKUP_WINDOWS = 6  # Passages read for a product name or Thai food serial when no record matched.
LOOKUP_TITLES = {  # Thai, English titles for each official lookup outcome.
    "record": ("พบข้อมูลในทะเบียน อย.", "Found in the Thai FDA register"),
    "no_match": ("ไม่พบข้อมูลจาก อย.", "No Thai FDA result"),
    "ambiguous": ("พบผลการค้นหาจาก อย. ที่ต้องตรวจเพิ่ม", "Thai FDA results need a closer look"),
    "unavailable": ("ตรวจกับ อย. ไม่สำเร็จ", "Thai FDA lookup unavailable"),
}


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


def seek_near(container, stream, origin):
    """Jump to the keyframe before a minute that starts later in a long video."""
    container.seek(max(0, int((origin - 1) / stream.time_base)), stream=stream)


def frames_until(container, stream, end):
    for frame in container.decode(stream):
        if frame.time is not None and frame.time > end:
            return
        yield frame


def decode_audio(container, stream, origin, duration, seek=False, stop=False):
    """Decode `duration` seconds from `origin`. `stop` ends before the end of a longer file."""
    audio = np.zeros(math.ceil(duration * SAMPLE_RATE), dtype=np.int16)
    resampler = av.AudioResampler(format="s16", layout="mono", rate=SAMPLE_RATE)
    cursor = 0
    has_samples = False
    if seek:
        seek_near(container, stream, origin)
    frames = frames_until(container, stream, origin + duration + 1) if stop else container.decode(stream)
    for decoded in chain(frames, (None,)):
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
    if not stop:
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


def decode_labels(container, stream, targets, origin, seek=False, stop=False):
    """Sample the frame displayed at each boundary in presentation time."""
    labels = {}
    target_index = 0
    previous = None
    previous_time = last_time = None
    frame_count = 0
    if seek:
        seek_near(container, stream, origin)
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
            if stop and target_index == len(targets):
                return labels  # The rest of a long video is outside this minute.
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


def decode_clip(file, start_ms=0):
    """Decode up to a minute of the clip, from start_ms when the video is longer.

    Returns the checked length, its windows, audio, frames and the actual start."""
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
            total_ms = round((container.duration or 0) / av.time_base * 1000)
            if total_ms < 1:
                raise InvalidCapture("The MP4 does not report a playable duration. Export it again.")
            # Longer videos are checked one minute at a time, from the chosen start.
            start_ms = min(max(0, int(start_ms)), max(0, total_ms - MAX_DURATION_MS))
            duration_ms = min(total_ms - start_ms, MAX_DURATION_MS)
            part = {"seek": start_ms > 0, "stop": start_ms + duration_ms < total_ms}
            duration = duration_ms / 1000
            origin = (container.start_time or 0) / av.time_base + start_ms / 1000
            samples = decode_audio(container, container.streams.audio[0], origin, duration, **part)

        segments = windows(duration_ms)
        targets = sorted({time for start, end in segments for time in label_times(start, end)})
        file.seek(0)
        with av.open(file, mode="r", format="mov", options=options) as container:
            video = container.streams.video[0]
            video.thread_type = "AUTO"  # Multithreaded decoding: several times faster on long or large videos.
            if video.codec_context.width * video.codec_context.height > MAX_PIXELS:
                raise InvalidCapture("Use video no larger than 4096 × 2304 pixels.")
            labels = decode_labels(container, video, targets, origin, **part)
    except av.error.FFmpegError as exc:
        raise InvalidCapture("The MP4 could not be decoded. Try exporting it again.") from exc
    return duration_ms, segments, samples, labels, start_ms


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


def frame_text(recognizer, jpeg):
    """Read printed text in both language orders, as the live lookup does."""
    lines = recognizer.read_label(jpeg).splitlines()
    read_thai = getattr(recognizer, "read_thai_text", None)
    if read_thai:
        lines += [line for line in read_thai(jpeg).splitlines() if line not in lines]
    return "\n".join(lines)


def product_query(finding, observed):
    """The identifier the live lookup would send for this passage, without sending it."""
    asked = []
    review_live_product(finding, observed, lookup=lambda query: asked.append(query) or {
        "status": "insufficient", "source": None, "detailTh": "", "detailEn": ""})
    return asked[0] if asked else ""


def look_up_clip_product(recognizer, passages, labels):
    """Check the clearest product name or Thai food serial in the clip with the Thai FDA.

    Uses the live extension's rules: only a label-like name or a food serial visible at
    both ends of a passage leaves this computer. Passages with an unverified claim go first."""
    texts = {}

    def text(time):
        jpeg = labels[time]
        if jpeg not in texts:
            texts[jpeg] = frame_text(recognizer, jpeg)
        return texts[jpeg]

    for start, end, finding in sorted(passages, key=lambda item: item[2]["state"] != "unknown")[:LOOKUP_WINDOWS]:
        times = label_times(start, end)
        observed = (finding.get("transcript", ""), text(times[-1]), text(times[0]))
        printed = normalise(observed[1] + "\n" + observed[2])
        if any(pattern.search(printed) for pattern in (PLANTY_NAME, SARA_NAME, LOT_BRAND)):
            continue  # The reviewed records, not a name search, speak for these products.
        if not product_query(finding, observed):
            continue
        result = review_live_product(finding, observed, lookup=check_live_sources)
        status = result.get("sourceStatus")
        if status not in LOOKUP_TITLES:
            continue
        if result["state"] != "match":
            result["titleTh"], result["titleEn"] = LOOKUP_TITLES[status]
        return start, end, result
    return None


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


@router.get(PROGRESS_PATH)
async def clip_progress(job: str = ""):
    return PROGRESS.get(job, {"phase": "waiting"})


@router.post(CLIP_PATH)
async def analyze_upload(request: Request, video: UploadFile, start: Annotated[int, Form(ge=0)] = 0,
                         job: Annotated[str, Form(max_length=64)] = ""):
    progress = {"phase": "reading", "checked": 0, "total": 0}
    if job:
        PROGRESS[job] = progress
    try:
        return await check_upload(request, video, start, progress)
    finally:
        PROGRESS.pop(job, None)


async def check_upload(request, video, start, progress):
    if not video.size:
        raise HTTPException(422, "Choose a non-empty MP4 in the video field.")
    if video.size > MAX_CLIP_BYTES:
        raise HTTPException(413, "Use an MP4 of up to 2 GiB.")
    try:
        duration_ms, segments, samples, labels, offset_ms = await run_in_threadpool(decode_clip, video.file, start)
    except InvalidCapture as exc:
        raise HTTPException(422, str(exc)) from exc
    progress.update(phase="checking", total=len(segments))

    async with create_task_group() as tasks:
        tasks.start_soon(cancel_on_disconnect, request, tasks.cancel_scope)
        response = await check_clip_windows(request.app.state.checker, duration_ms, segments, samples, labels,
                                            offset_ms, progress)
        tasks.cancel_scope.cancel()  # Stop listening once the report is ready.
        return response
    return Response(status_code=499)  # Client closed the request.


async def check_clip_windows(checker, duration_ms, segments, samples, labels, offset_ms=0, progress=None):
    progress = {} if progress is None else progress
    # Times in the report are positions in the uploaded video, so replay works for any minute.
    report = {"durationMs": duration_ms, "offsetMs": offset_ms, "checkedWindows": 0,
              "totalWindows": len(segments), "findings": []}
    passages = []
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
            report["error"] = {"startMs": start + offset_ms, "endMs": end + offset_ms, "detail": detail}
            return JSONResponse(report, status_code=code, headers=headers)

        report["checkedWindows"] += 1
        progress["checked"] = report["checkedWindows"]
        passages.append((start, end, finding))
        if finding["state"] == "quiet":
            continue
        if findings and start + offset_ms < findings[-1]["endMs"] and finding_key(finding) == finding_key(findings[-1]):
            findings[-1]["endMs"] = end + offset_ms
            if finding.get("alertLot"):
                findings[-1]["labelText"] = finding["labelText"]
        else:
            findings.append({**finding, "startMs": start + offset_ms, "endMs": end + offset_ms})
    # No reviewed record covers this product: ask the Thai FDA about what the label shows.
    recognizer = getattr(checker, "recognizer", None)
    if hasattr(recognizer, "read_label") and not any(item["state"] in ("warning", "match") for item in findings):
        progress["phase"] = "fda"
        try:
            found = await run_in_threadpool(look_up_clip_product, recognizer, passages, labels)
        except Exception as exc:  # An official site or OCR failure must not discard the checked passages.
            logging.error("Thai FDA lookup for the clip failed (%s)", type(exc).__name__)
            found = None
        if found:
            start, end, result = found
            findings.append({**result, "startMs": start + offset_ms, "endMs": end + offset_ms})
            findings.sort(key=lambda item: item["startMs"])
            report["fdaLookup"] = result.get("sourceStatus")
    if not any(item["state"] == "match" and (item.get("source") or {}).get("url") == SARA_RECORD["url"]
               for item in findings):
        progress["phase"] = "labels"
        try:
            comparison = await compare_upload_frames(checker, duration_ms, labels)
        except Exception as exc:
            # The spoken pass completed, but an unreadable frame or unavailable OCR
            # must not turn an incomplete visual check into an apparently full report.
            logging.error("Printed-label comparison unavailable (%s)", type(exc).__name__)
            report["error"] = {"startMs": offset_ms, "endMs": offset_ms + duration_ms,
                               "detail": "Printed-label comparison unavailable. Try again."}
            code = exc.status_code if isinstance(exc, HTTPException) else 503
            return JSONResponse(report, status_code=code, headers=headers)
        if comparison:
            report["screenComparisons"] = [{**comparison, "startMs": comparison["startMs"] + offset_ms,
                                            "endMs": comparison["endMs"] + offset_ms}]
    return JSONResponse(report, headers=headers)
