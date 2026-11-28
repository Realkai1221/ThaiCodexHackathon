import io
import unittest
from types import SimpleNamespace
from unittest.mock import Mock, patch

import numpy as np
from PIL import Image

from analyzer.evidence import assess
from analyzer.recognition import LocalRecognizer, clean_transcript, enclosed_phrases, named_statement


class RecognitionTests(unittest.TestCase):
    label = "SARA\nPARACETAMOL 500 mg\n1A 821/43"
    cream = "PLANTY LIFE"
    dosage = "ระบุว่ามีพาราเซตามอล 500 มิลลิกรัมต่อเม็ด"

    def run_window(self, label, readings, *, cut=False):
        recognizer = object.__new__(LocalRecognizer)
        recognizer.transcribe = Mock(side_effect=readings)
        recognizer.read_label = Mock(return_value=label)
        frame = io.BytesIO()
        Image.new("RGB", (16, 16)).save(frame, format="JPEG")
        samples = np.full(16000, 0.1, dtype=np.float32)
        if not cut:
            samples[-3200:] = 0
        with patch("analyzer.recognition.speech_samples", return_value=samples):
            transcript, end, start = recognizer.recognize(b"audio", frame.getvalue(), frame.getvalue())
        return assess(transcript, end, start)["state"], recognizer.transcribe.call_count

    def test_price_and_negation_never_prime_the_recognizer(self):
        for speech in ["ราคา 99 บาทค่ะ", "ครีมนี้ใช้รักษาข้ออักเสบไม่ได้ค่ะ"]:
            self.assertEqual(self.run_window(self.cream, [speech]), ("quiet", 1))
        self.assertEqual(self.run_window(self.cream, ["ครีมนี้ใช้รักษาข้ออักเสบ"], cut=True), ("quiet", 0))

    def test_clear_label_reading_can_clarify_a_spelling(self):
        self.assertEqual(self.run_window(self.label, ["ฉลากระบุว่ามีภาระเศษตามโอน 500 มิลลิกรัมต่อเม็ด", self.dosage]),
                         ("match", 2))
        for speech in ["ไอบูโพรเฟน 500 มิลลิกรัม", "ฉลากระบุว่ายานี้ 500 มิลลิกรัม",
                       self.dosage + " และดีกว่ายาทุกตัว"]:
            self.assertEqual(self.run_window(self.label, [speech]), ("unknown", 1))

    def test_glossary_loop_is_dropped(self):
        self.assertEqual(clean_transcript("อาหารเสริม อาหารเสริม อาหารเสริม อาหารเสริม"), "")

    def test_named_statement_needs_pauses_and_following_audio(self):
        samples = np.full(16000 * 6, 0.1, dtype=np.float32)
        samples[16000:20000] = 0
        samples[64000:68000] = 0
        self.assertEqual(enclosed_phrases(samples), [(1.12, 4.12)])
        self.assertEqual(enclosed_phrases(samples[:72000]), [])
        self.assertEqual(enclosed_phrases(samples[20000:]), [])
        self.assertEqual(enclosed_phrases(samples[:50]), [])

    def test_full_context_vetoes_denied_or_reported_internal_statement(self):
        claim = "แพลนตี้ไลฟ์เป็นครีมสมุนไพรบำบัดอาการปวดข้อและโรคกระดูก"
        words = [SimpleNamespace(word=claim, start=1.5, end=4)]
        for before, after, expected in [
            ("", "ที่พัฒนาขึ้นโดยใช้สูตรเฉพาะ", claim),
            ("อย่าเชื่อถ้าเขาบอกว่า", "", ""),
            ("", "ไม่ใช่ความจริง", ""),
            ("มีข่าวลือว่า", "", ""),
        ]:
            segment = SimpleNamespace(text=before + claim + after, words=words)
            self.assertEqual(named_statement([segment], [(1, 4.5)]), expected)
        generic = "ครีมนี้ใช้รักษาข้ออักเสบได้ค่ะ"
        self.assertEqual(named_statement([SimpleNamespace(text=generic, words=[
            SimpleNamespace(word=generic, start=1.5, end=4)
        ])], [(1, 4.5)]), "")

    def test_internal_claim_needs_independent_legible_logo(self):
        # Speech and first-pass OCR observed in an actual 10.5 second browser capture.
        claim = "Planty Life เป็นครีมสมุนไพรบำบัดอาการปวดข้อ และโรคกระดูก"
        end_label = "PJanty\ntife\nbody cream"
        samples = np.full(16000 * 6, 0.1, dtype=np.float32)
        samples[16000:20000] = samples[64000:68000] = 0
        for logo, first, suffix, outcome, reads in [
            ("Planty Life", "Planty\nbody cream", "ที่พัฒนาขึ้น", "warning", 1),
            ("Planty", "Planty\nbody cream", "", "quiet", 1),
            ("Planty Life", "SARA", "", "quiet", 0),
            ("Planty Life", "SIDEGRA", "", "quiet", 0),
            ("Planty Life", "Planty\nbody cream", "ไม่ได้", "quiet", 0),
        ]:
            with self.subTest(logo=logo, first=first, suffix=suffix):
                recognizer = object.__new__(LocalRecognizer)
                recognizer.read_label = Mock(side_effect=[end_label, first])
                recognizer.read_logo = Mock(return_value=logo)
                recognizer._segments = Mock(return_value=[SimpleNamespace(
                    text="990 บาท Planty Life คืออะไร " + claim + suffix,
                    words=[SimpleNamespace(word=claim, start=1.5, end=4)],
                )])
                with patch("analyzer.recognition.speech_samples", return_value=samples), patch("analyzer.recognition.verify_frame"):
                    transcript, end, start = recognizer.recognize(b"audio", b"end frame", b"start frame")
                result = assess(transcript, end, start, mixed_scene=True)
                self.assertEqual(result["state"], outcome)
                self.assertEqual(recognizer.read_logo.call_count, reads)
                if outcome == "warning":
                    self.assertEqual(result["scope"], "spoken-claim")
                    self.assertEqual(transcript, claim)


if __name__ == "__main__":
    unittest.main()
