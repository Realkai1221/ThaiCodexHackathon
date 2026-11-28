import io
import unittest
from unittest.mock import Mock, patch

import numpy as np
from PIL import Image

from analyzer.evidence import assess
from analyzer.recognition import LocalRecognizer, clean_transcript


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


if __name__ == "__main__":
    unittest.main()
