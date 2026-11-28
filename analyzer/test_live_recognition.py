import unittest
from types import SimpleNamespace
from unittest.mock import Mock, patch

import numpy as np

from analyzer.recognition import EMPTY_READING, LocalRecognizer, has_health_context


class LiveRecognitionTests(unittest.TestCase):
    def setUp(self):
        self.reader = object.__new__(LocalRecognizer)
        self.reader.read_label = Mock(side_effect=lambda jpeg: jpeg.decode())
        self.reader.read_thai_text = Mock(return_value="")
        self.reader.transcribe = Mock()
        self.samples = np.full(6 * 16000, .12, dtype=np.float32)
        self.enterContext(patch("analyzer.recognition.verify_frame"))
        self.enterContext(patch("analyzer.recognition.speech_samples", return_value=self.samples))

    def test_cut_live_claim_is_observed_only_and_never_reworded(self):
        label = b"EXAMPLE BRAND\nMAGNESIUM"
        saying = "เขาถามว่าช่วยให้นอนหลับไหม ไม่ได้หมายความว่ารักษาโรคนอนไม่หลับ"
        self.reader.transcribe.return_value = saying
        reviewed, observed = self.reader.recognize_live(b"audio", label, label)
        self.assertEqual(reviewed, EMPTY_READING)
        self.assertEqual(observed, (saying, label.decode(), label.decode()))
        self.reader.read_label.assert_called_once_with(label)
        self.reader.read_thai_text.assert_not_called()
        self.assertEqual(self.reader.transcribe.call_count, 1)

        # Upload callers still discard the unfinished utterance entirely.
        self.assertEqual(self.reader.recognize(b"audio", label, label), EMPTY_READING)
        self.assertEqual(self.reader.transcribe.call_count, 1)

    def test_silent_label_is_observable_but_no_speech_is_invented(self):
        self.samples.fill(0)
        reviewed, observed = self.reader.recognize_live(b"audio", b"Vitamin C", b"a different label")
        self.assertEqual(reviewed, EMPTY_READING)
        self.assertEqual(observed, ("", "Vitamin C", "a different label"))
        self.reader.transcribe.assert_not_called()
        self.reader.read_thai_text.assert_not_called()

    def test_thai_first_text_preserves_both_readings_and_actual_frames(self):
        self.reader.transcribe.return_value = "ช่วยเรื่องการนอนและการผ่อนคลาย"
        self.reader.read_thai_text.side_effect = ["ไทยสมุนไพร\nไทยสมุนไพร\n12345", "ผลิตภัณฑ์ทดสอบ"]
        reviewed, (_, end, start) = self.reader.recognize_live(b"audio", b"herbal", b"label")
        self.assertEqual(reviewed, EMPTY_READING)
        self.assertEqual(end, "herbal\nไทยสมุนไพร")
        self.assertEqual(start, "label\nผลิตภัณฑ์ทดสอบ")

    def test_single_unprompted_pass_supply_full_context_and_reviewed_clause(self):
        self.samples[16000:20000] = self.samples[64000:68000] = 0
        claim = "แพลนตี้ไลฟ์เป็นครีมสมุนไพรบำบัดอาการปวดข้อและโรคกระดูก"
        full = "ราคาเก้าร้อยบาท " + claim + " ค่ะคุณผู้ชม"
        self.reader._segments = Mock(return_value=[SimpleNamespace(
            text=full, words=[SimpleNamespace(word=claim, start=1.5, end=3.5)]
        )])
        reviewed, observed = self.reader.recognize_live(b"audio", b"Planty Life", b"Planty Life")
        self.assertEqual(reviewed[0], claim)
        self.assertEqual(observed[0], full)
        self.reader.transcribe.assert_not_called()
        self.assertEqual(self.reader._segments.call_count, 1)

    def test_clarified_dose_never_leaks_into_general_observation(self):
        self.samples[-3200:] = 0
        uncertain = "ฉลากระบุว่ามีภาระเศษตามโอน 500 มิลลิกรัมต่อเม็ด"
        clarified = "ระบุว่ามีพาราเซตามอล 500 มิลลิกรัมต่อเม็ด"
        self.reader.transcribe.side_effect = [uncertain, clarified]
        jpeg = b"SARA\nPARACETAMOL 500 mg\n1A 821/43"
        reviewed, observed = self.reader.recognize_live(b"audio", jpeg, jpeg)
        self.assertEqual(reviewed[0], clarified)
        self.assertEqual(observed[0], uncertain)

    def test_health_routing_is_not_a_product_or_truth_assertion(self):
        for cue in ["MAGNESIUM BISGLYCINATE", "ช่วยผ่อนคลาย", "การนอน", "ไม่มีวิตามินซี", "ลดน้ำตาล"]:
            self.assertTrue(has_health_context(cue), cue)
        for words in ["990 บาท", "สวัสดีค่ะ", "SIAM TEXTILE", "free shipping"]:
            self.assertFalse(has_health_context(words), words)
