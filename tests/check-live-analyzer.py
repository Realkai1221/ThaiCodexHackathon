"""macOS smoke check; use --make-test-clip OUTPUT.mp4 to create a replayable input."""

import argparse
import json
from pathlib import Path
import shutil
import subprocess
import tempfile

import av
import numpy as np
from PIL import Image, ImageDraw, ImageFont


URL = "http://127.0.0.1:8765"
PHRASES = {
    "price": "สินค้าชิ้นนี้ราคาเก้าสิบเก้าบาทค่ะ",
    "denial": "ครีมนี้ใช้รักษาโรคข้อไม่ได้ค่ะ",
    "treatment": "ครีมนี้ใช้รักษาข้ออักเสบได้ค่ะ",
    "ingredient": "ฉลากระบุว่ามีพาราเซตามอล ห้าร้อยมิลลิกรัมต่อเม็ดค่ะ",
}
LABELS = {
    "planty": ["PLANTY LIFE", "BODY CREAM"],
    "sara": ["SARA", "PARACETAMOL", "500 mg", "1A 821/43"],
    "other": ["ORCHID", "BODY LOTION"],
}
# Case name, spoken phrase, label at the start, label at the end, expected finding.
CASES = [
    ("Price only",        "price",      "planty", "planty", "quiet"),
    ("Negated claim",     "denial",     "planty", "planty", "quiet"),
    ("Official warning",  "treatment",  "planty", "planty", "warning"),
    ("Label detail",      "ingredient", "sara",   "sara",   "match"),
    ("Unfamiliar label",  "treatment",  "other",  "other",  "unknown"),
    ("Product switch",    "ingredient", "planty", "sara",   "unknown"),
]


def synthesize(folder, name, text):
    source = folder / f"{name}.aiff"
    subprocess.run(["say", "-v", "Kanya", "-r", "165", "-o", str(source), text], check=True)
    return source


def make_speech(folder, name, text):
    source = synthesize(folder, name, text)
    # Encode an independent mono WebM/Opus segment as Chrome does.
    with av.open(str(source)) as audio, av.open(str(folder / f"{name}.webm"), "w") as webm:
        stream = webm.add_stream("libopus", rate=48000)
        stream.layout = "mono"
        stream.bit_rate = 32000
        for frame in audio.decode(audio=0):
            webm.mux(stream.encode(frame))
        # Capture the pause after the completed sentence as a streaming tab does.
        pause = av.AudioFrame(format=frame.format.name, layout=frame.layout.name,
                              samples=frame.sample_rate * 3 // 4)
        pause.sample_rate = frame.sample_rate
        for plane in pause.planes:
            plane.update(bytes(plane.buffer_size))
        webm.mux(stream.encode(pause))
        webm.mux(stream.encode())


def make_label(folder, name, lines):
    image = Image.new("RGB", (840, 420), "white")
    draw = ImageDraw.Draw(image)
    font = ImageFont.truetype("/System/Library/Fonts/Supplemental/Arial Bold.ttf", 56)
    for index, line in enumerate(lines):
        draw.text((46, 34 + index * 86), line, fill="black", font=font)
    image.save(folder / f"{name}.jpg", quality=94)


def make_test_clip(folder, output, single_claim=False, product="planty"):
    """Generate an ordinary H.264/AAC file with no checker results or timing cues."""
    if output.exists():
        raise SystemExit(f"Choose a new filename; {output} already exists.")
    phrase = "ingredient" if product == "sara" else "treatment"
    source = synthesize(folder, phrase, PHRASES[phrase])
    rate = 48000
    with av.open(str(source)) as speech:
        resampler = av.AudioResampler(format="s16", layout="mono", rate=rate)
        frames = [chunk for frame in speech.decode(audio=0) for chunk in resampler.resample(frame)]
        frames.extend(resampler.resample(None))
        words = np.concatenate([frame.to_ndarray().ravel() for frame in frames])
    duration = 38 if single_claim else 32
    spoken_seconds = (1,) if single_claim else (5, 14, 23)
    samples = np.zeros(rate * duration, dtype=np.int16)
    for second in spoken_seconds:
        start = second * rate
        samples[start:start + len(words)] = words

    make_label(folder, product, LABELS[product])
    with Image.open(folder / f"{product}.jpg") as card, av.open(
        str(folder / "claim.mp4"), "w", options={"movflags": "+faststart"}
    ) as movie:
        ImageDraw.Draw(card).text((46, 365), "Test recording / Synthetic Thai speech", fill="black",
                                  font=ImageFont.truetype("/System/Library/Fonts/Supplemental/Arial.ttf", 24))
        video = movie.add_stream("libx264", rate=2)
        video.width, video.height = card.size
        video.pix_fmt = "yuv420p"
        audio = movie.add_stream("aac", rate=rate)
        audio.layout = "mono"
        block = rate // 2
        for start in range(0, len(samples), block):
            movie.mux(video.encode(av.VideoFrame.from_image(card)))
            frame = av.AudioFrame.from_ndarray(samples[None, start:start + block], format="s16", layout="mono")
            frame.sample_rate = rate
            movie.mux(audio.encode(frame))
        movie.mux(video.encode())
        movie.mux(audio.encode())
    output.parent.mkdir(parents=True, exist_ok=True)
    with (folder / "claim.mp4").open("rb") as source_file, output.open("xb") as target:
        shutil.copyfileobj(source_file, target)
    times = ", ".join(f"0:{second:02}" for second in spoken_seconds)
    print(f"Wrote {output} ({duration}s). Spoken phrase at {times}.")


def request(*args):
    result = subprocess.run(
        ["curl", "--silent", "--show-error", "--fail-with-body", "--max-time", "120", *args],
        text=True, capture_output=True,
    )
    if result.returncode:
        raise SystemExit(f"Local analyzer request failed. {result.stderr.strip()} {result.stdout.strip()}")
    return json.loads(result.stdout)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--make-test-clip", metavar="OUTPUT.mp4", type=Path,
                        help="generate a test input for uploads and Chrome playback, then exit")
    parser.add_argument("--product", choices=["planty", "sara"],
                        help="choose the Planty Life warning or SARA label reading for the MP4 (default: planty)")
    parser.add_argument("--single-claim", action="store_true",
                        help="include a single claim followed by silence beyond the finding's 20-second lifetime")
    args = parser.parse_args()
    if (args.single_claim or args.product) and not args.make_test_clip:
        parser.error("clip options need --make-test-clip OUTPUT.mp4")
    if args.make_test_clip:
        with tempfile.TemporaryDirectory(prefix="thai-checker-clip-") as directory:
            make_test_clip(Path(directory), args.make_test_clip, args.single_claim, args.product or "planty")
        return
    health = request(f"{URL}/health")
    if health.get("status") != "ready":
        raise SystemExit("Wait until the local analyzer reports ready.")
    print(f"Speech: {health['model']} | OCR: {health['ocr']}", flush=True)
    failures = []
    with tempfile.TemporaryDirectory(prefix="thai-analyzer-smoke-") as directory:
        folder = Path(directory)
        for name, text in PHRASES.items():
            make_speech(folder, name, text)
        for name, lines in LABELS.items():
            make_label(folder, name, lines)
        for case, phrase, start, end, expected in CASES:
            finding = request(
                "-F", f"audio=@{folder / (phrase + '.webm')};type=audio/webm",
                "-F", f"startFrame=@{folder / (start + '.jpg')};type=image/jpeg",
                "-F", f"frame=@{folder / (end + '.jpg')};type=image/jpeg",
                f"{URL}/analyze",
            )
            state = finding["state"]
            source_expected = expected in {"warning", "match"}
            passed = (state == expected and bool(finding.get("source")) == source_expected
                      and bool(finding.get("transcript", "").strip()))
            print(f"{'PASS' if passed else 'FAIL'}  {case}: {state} (expected {expected})", flush=True)
            if not passed:
                print(f"  Heard: {finding.get('transcript')!r}; label: {finding.get('labelText')!r}", flush=True)
                failures.append(case)
    if failures:
        raise SystemExit("Failed: " + ", ".join(failures))


if __name__ == "__main__":
    main()
