"""Offline speech and image recognition. Models persist; captured media does not."""

import io
import os
import platform
import re
import shutil
import subprocess
import tempfile
from difflib import SequenceMatcher
from pathlib import Path

import av
import numpy as np
from faster_whisper import WhisperModel
from PIL import Image, UnidentifiedImageError

from .evidence import (
    AMOUNT_PREFIX, DOSE_CUE, HEALTH_CLAIM, LABEL_PREFIX, LOT_BRAND, NAMED_PLANTY_TREATMENT,
    NEGATION, PRINTED_PLANTY_NAME, SARA_NAME, assess, normalise,
)
from .printed_logo import read_planty_logo


DEFAULT_MODEL = "Thaweewat/whisper-th-small-ct2"
INGREDIENT_NAMES = "พาราเซตามอล ไอบูโพรเฟน วิตามิน"
LABEL_END = re.compile(r"(?:\s*(?:ต่อ(?:หนึ่ง|1)?เม็ด|per tablet|ครับ|ค่ะ|คะ|นะ|จ้ะ|จ้า))*[ .!]*")
COMPETING_INGREDIENT = re.compile(r"ไอบูโพรเฟน|แอสไพริน|วิตามิน|ibuprofen|aspirin|vitamin")
HEARD_INGREDIENT = re.compile(LABEL_PREFIX + r"([ก-๙]{5,18}?)" + AMOUNT_PREFIX)
THAI_SOUND_ALIKES = str.maketrans({"ภ": "พ", "ศ": "ซ", "ษ": "ซ", "ส": "ซ", "ณ": "น", "ฬ": "ล"})

# Routing a fragment to a source search never grants it a verified finding.
HEALTH_CONTEXT = re.compile(
    r"อาหารเสริม|ผลิตภัณฑ์เสริมอาหาร|วิตามิน|แมกนีเซียม|แม็กนีเซียม|แคลเซียม|คอลลาเจน|"
    r"ภูมิคุ้มกัน|เสริมภูมิ|การนอน|นอนไม่หลับ|หลับสบาย|นอนหลับ|ผ่อนคลาย|ขับถ่าย|ลดน้ำหนัก|"
    r"ลดน้ำตาล|ลดไขมัน|บรรเทา|รักษาโรค|กระดูกพรุน|บำรุง(?:ตับ|ไต|ข้อ|สมอง|หัวใจ)|"
    r"\b(?:supplements?|vitamins?|magnesium|calcium|collagen|probiotics?|sleep|insomnia|"
    r"relaxation|immune|immunity|blood sugar|joint pain|weight loss)\b"
)
THAI_TEXT = re.compile(r"[ก-๙]{3,}")
EMPTY_READING = ("", "", "")


def has_health_context(text):
    """Identify language worth checking. A question or denial still contains context."""
    words = normalise(text)
    return bool(HEALTH_CONTEXT.search(words) or HEALTH_CLAIM.search(words))


def resembles_ingredient(before_dose):
    # Require a similar independently heard word in the ingredient position
    # before a prompted pass can supply its spelling.
    heard = HEARD_INGREDIENT.fullmatch(re.sub(r"\s+", "", before_dose))
    if not heard:
        return False
    similar = SequenceMatcher(None, heard.group(1).translate(THAI_SOUND_ALIKES), "พาราเซตามอล")
    return similar.ratio() >= 0.67


def clean_transcript(text):
    # Whisper can loop on short fragments, even with a high average probability.
    compact = re.sub(r"[\s.,!?]+", "", text)
    return "" if re.search(r"(.{4,}?)\1\1", compact) else text


def ends_during_speech(samples):
    # A Thai negation can come after the treatment or strength. Defer active
    # boundaries to a later overlapping window with a pause after the claim.
    block = 320  # 20 ms at 16 kHz
    if len(samples) < block * 6:
        return True
    blocks = samples[-(len(samples) // block * block):].reshape(-1, block)
    levels = np.sqrt(np.mean(blocks ** 2, axis=1))
    return bool(np.max(levels[-6:]) > max(0.003, np.max(levels) * 0.05))


def enclosed_phrases(samples):
    """Find spans between two audible pauses, with context after the second pause."""
    block = 320  # 20 ms at 16 kHz
    if len(samples) < 16000 * 2:
        return []
    levels = np.sqrt(np.mean(samples[:len(samples) // block * block].reshape(-1, block) ** 2, axis=1))
    quiet = levels < max(0.003, np.max(levels) * 0.05)
    runs = np.flatnonzero(np.diff(np.r_[False, quiet, False])).reshape(-1, 2)
    # A sustained dip distinguishes a phrase boundary from a stop consonant.
    pauses = [(start + end) * 0.01 for start, end in runs if end - start >= 10]
    duration = len(samples) / 16000
    return [(left, right) for left, right in zip(pauses, pauses[1:])
            if right - left >= 1.0 and duration - right >= 1.0]


REPORTED_CLAIM = re.compile(r"อ้างว่า|กล่าวอ้าง|กล่าวว่า|บอกว่า|ถามว่า|ข่าว|ลือ|อย่า|ระวัง|หลอก|โกหก|เท็จ|ยกตัวอย่าง|จริงไหม"
                            r"|\b(?:claims? that|allegedly|rumou?r|scam|debunk(?:ed)?|denied|quoted?)\b")


def named_statement(segments, phrases):
    # Inspect the whole unprompted passage before isolating anything. Taking a
    # clause out of a correction, quotation or denial can reverse its meaning.
    full_text = clean_transcript(" ".join(segment.text.strip() for segment in segments))
    context = normalise(full_text)
    if not full_text or NEGATION.search(context) or REPORTED_CLAIM.search(context):
        return ""
    words = [word for segment in segments for word in segment.words]
    for left, right in phrases:
        phrase = "".join(word.word for word in words if left < (word.start + word.end) / 2 < right).strip()
        if NAMED_PLANTY_TREATMENT.fullmatch(re.sub(r"\s+", "", normalise(phrase))):
            return phrase
    return ""


class InvalidCapture(ValueError):
    pass


def speech_samples(blob):
    """Decode a short WebM/Opus recording to bounded mono 16 kHz float audio."""
    pieces = []
    count = 0
    try:
        with av.open(io.BytesIO(blob), format="webm") as container:
            if not container.streams.audio:
                raise InvalidCapture("The WebM recording has no audio track.")
            resampler = av.AudioResampler(format="s16", layout="mono", rate=16000)
            for frame in container.decode(container.streams.audio[0]):
                for output in resampler.resample(frame):
                    count += output.samples
                    if count > 16000 * 15:
                        raise InvalidCapture("Audio segments must be at most 15 seconds.")
                    pieces.append(output.to_ndarray().ravel())
            for output in resampler.resample(None):
                pieces.append(output.to_ndarray().ravel())
    except av.error.FFmpegError as exc:
        raise InvalidCapture("Send an independently decodable WebM audio segment.") from exc
    if not pieces:
        raise InvalidCapture("The capture contains no audio samples.")
    return np.concatenate(pieces).astype(np.float32) / 32768.0


def verify_frame(jpeg):
    try:
        with Image.open(io.BytesIO(jpeg)) as frame:
            if frame.format != "JPEG" or frame.width * frame.height > 4096 * 2304:
                raise InvalidCapture("Send a JPEG frame of at most 4096 × 2304 pixels.")
            frame.verify()
    except (UnidentifiedImageError, Image.DecompressionBombError, OSError) as exc:
        raise InvalidCapture("The captured JPEG is invalid.") from exc


class LocalRecognizer:
    def __init__(self):
        self.work = tempfile.TemporaryDirectory(prefix="stream-check-ocr-")
        self.ocr_name, self.ocr_command = self.prepare_ocr()
        self.model_name = os.environ.get("THAI_WHISPER_MODEL", DEFAULT_MODEL)
        self.model = WhisperModel(self.model_name, device="cpu", compute_type="int8")

    def prepare_ocr(self):
        if platform.system() == "Darwin" and shutil.which("clang"):
            binary = Path(self.work.name) / "read-frame"
            try:
                developer = Path(subprocess.check_output(["xcode-select", "-p"], text=True).strip())
                sdk_roots = [developer / "SDKs/MacOSX.sdk",
                             developer / "Platforms/MacOSX.platform/Developer/SDKs/MacOSX.sdk"]
                sdk = next((root for root in sdk_roots if root.is_dir()), None)
                subprocess.run([
                    "clang", *(["-isysroot", str(sdk)] if sdk else []),
                    "-fobjc-arc", str(Path(__file__).with_name("recognize.m")),
                    "-framework", "Foundation", "-framework", "Vision", "-o", str(binary),
                ], check=True, timeout=180)
                return "Apple Vision", [str(binary)]
            except (OSError, subprocess.SubprocessError):
                if not shutil.which("tesseract"):
                    raise RuntimeError("Install Xcode Command Line Tools or Tesseract with English language data.")
        executable = shutil.which("tesseract")
        if not executable:
            raise RuntimeError("Install Tesseract with English language data (Thai optional).")
        result = subprocess.run([executable, "--list-langs"], capture_output=True, text=True, check=True)
        languages = result.stdout.split()
        if "eng" not in languages:
            raise RuntimeError("Tesseract needs its English language data to read the two recorded brand names.")
        lang = "eng+tha" if "tha" in languages else "eng"
        return f"Tesseract ({lang})", [executable, "stdin", "stdout", "-l", lang, "--psm", "11"]

    @staticmethod
    def _read_text(command, jpeg):
        result = subprocess.run(
            command, input=jpeg, capture_output=True, timeout=20, check=True,
        )
        return result.stdout.decode("utf-8", errors="replace").strip()[:3000]

    def read_label(self, jpeg):
        return self._read_text(self.ocr_command, jpeg)

    def read_logo(self, jpeg):
        if self.ocr_name == "Apple Vision":
            return read_planty_logo(jpeg, self.ocr_command)
        return ""

    def read_thai_text(self, jpeg):
        # Mixed-script packaging and Thai ad copy need different language priorities.
        if self.ocr_name == "Apple Vision":
            return self._read_text([*self.ocr_command, "--thai-first"], jpeg)
        if "eng+tha" in self.ocr_command:
            command = ["tha" if part == "eng+tha" else part for part in self.ocr_command]
            return self._read_text(command, jpeg)
        return ""

    def _segments(self, samples, vocabulary=None, *, word_timestamps=False):
        segments, _ = self.model.transcribe(
            samples, language="th", beam_size=3, temperature=0.0, initial_prompt=vocabulary,
            condition_on_previous_text=False, vad_filter=True,
            vad_parameters={"min_silence_duration_ms": 300},
            word_timestamps=word_timestamps,
        )
        segments = list(segments)
        # Dropping a low-quality segment could erase a preceding or trailing negation.
        if any(s.avg_logprob < -1.0 or s.compression_ratio > 2.4 for s in segments):
            return []
        return segments

    def transcribe(self, samples, vocabulary=None):
        segments = self._segments(samples, vocabulary)
        return clean_transcript(" ".join(s.text.strip() for s in segments).strip()[:2000])

    def recognize(self, audio, jpeg, start_jpeg):
        reviewed, _ = self._recognize_window(audio, jpeg, start_jpeg, live=False)
        return reviewed

    def recognize_live(self, audio, jpeg, start_jpeg):
        """Return (strict reading, source-search observation), each (speech, end OCR, start OCR).

        Only the first reading can be used for an existing warning or match. The
        observation may contain an unfinished sentence and preserves the entire
        available unprompted transcript, including denials and qualifications.
        """
        reviewed, observed = self._recognize_window(audio, jpeg, start_jpeg, live=True)
        speech, end, start = observed
        if has_health_context(speech):
            end = self._live_label(jpeg, end)
            start = end if jpeg == start_jpeg else self._live_label(start_jpeg, start)
        return reviewed, (speech, end, start)

    def _live_label(self, jpeg, reading):
        # Try the alternate language order only when a health-related utterance
        # accompanies a label whose health terminology hasn't been read yet.
        text = normalise(reading)
        if (has_health_context(text) or PRINTED_PLANTY_NAME.search(text)
                or SARA_NAME.search(text) or LOT_BRAND.search(text)):
            return reading
        known = set(reading.splitlines())
        additions = []
        for line in self.read_thai_text(jpeg).splitlines():
            if THAI_TEXT.search(line) and line not in known:
                additions.append(line)
                known.add(line)
        if not additions:
            return reading
        # Preserve both observations, including contradictory print.
        return "\n".join(filter(None, [reading, *additions]))

    def _recognize_window(self, audio, jpeg, start_jpeg, *, live):
        verify_frame(jpeg)
        verify_frame(start_jpeg)
        samples = speech_samples(audio)
        has_audio = np.sqrt(np.mean(samples ** 2)) >= 0.0003
        if has_audio and ends_during_speech(samples):
            return self._recognize_open_window(samples, jpeg, start_jpeg, live=live)

        heard = self.transcribe(samples) if has_audio else ""
        if not heard and not live:
            return EMPTY_READING, EMPTY_READING
        label = self.read_label(jpeg)
        start_label = label if start_jpeg == jpeg else self.read_label(start_jpeg)
        observed = (heard, label, start_label)
        if not heard:
            return EMPTY_READING, observed
        speech = normalise(heard)
        if NEGATION.search(speech):
            return observed, observed
        # Only a clearly heard dose can trigger a vocabulary-assisted spelling
        # check. Source search always receives the independent first pass.
        dose = DOSE_CUE.search(speech)
        if (dose and LABEL_END.fullmatch(speech[dose.end():]) and resembles_ingredient(speech[:dose.start()])
                and not HEALTH_CLAIM.search(speech)
                and not COMPETING_INGREDIENT.search(speech)
                and assess(heard, label, start_label)["state"] != "match"):
            clarified = self.transcribe(samples, INGREDIENT_NAMES)
            if assess(clarified, label, start_label)["state"] == "match":
                return (clarified, label, start_label), observed
        return observed, observed

    def _recognize_open_window(self, samples, jpeg, start_jpeg, *, live):
        phrases = enclosed_phrases(samples)
        if not phrases and not live:
            return EMPTY_READING, EMPTY_READING
        label = self.read_label(jpeg)
        visible = normalise(label)
        printed_name = PRINTED_PLANTY_NAME.search(visible)
        cream_hint = printed_name or "cream" in visible or "ครีม" in visible
        named_pass = phrases and cream_hint and not (SARA_NAME.search(visible) or LOT_BRAND.search(visible))
        statement = ""
        full_speech = ""
        if named_pass:
            segments = self._segments(samples, word_timestamps=True)
            statement = named_statement(segments, phrases)
            if live:
                full_speech = clean_transcript(" ".join(s.text.strip() for s in segments).strip()[:2000])
        elif live:
            full_speech = self.transcribe(samples)

        if not statement and not live:
            return EMPTY_READING, EMPTY_READING
        start_label = label if start_jpeg == jpeg else self.read_label(start_jpeg)
        observed = (full_speech, label, start_label)
        start_visible = normalise(start_label)
        if not statement or SARA_NAME.search(start_visible) or LOT_BRAND.search(start_visible):
            return EMPTY_READING, observed
        if not printed_name:
            logo = self.read_logo(jpeg)
            if not PRINTED_PLANTY_NAME.fullmatch(normalise(logo)):
                return EMPTY_READING, observed
            label += "\n" + logo
        return (statement, label, label if start_jpeg == jpeg else start_label), observed
