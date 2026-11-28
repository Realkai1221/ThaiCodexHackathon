"""macOS smoke check. With the analyzer running, use its venv: python tests/check-live-analyzer.py"""

import json
from pathlib import Path
import subprocess
import tempfile

import av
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


def make_speech(folder, name, text):
    source = folder / f"{name}.aiff"
    subprocess.run(["say", "-v", "Kanya", "-r", "165", "-o", str(source), text], check=True)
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


def request(*args):
    result = subprocess.run(
        ["curl", "--silent", "--show-error", "--fail-with-body", "--max-time", "120", *args],
        text=True, capture_output=True,
    )
    if result.returncode:
        raise SystemExit(f"Local analyzer request failed. {result.stderr.strip()} {result.stdout.strip()}")
    return json.loads(result.stdout)


def main():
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
