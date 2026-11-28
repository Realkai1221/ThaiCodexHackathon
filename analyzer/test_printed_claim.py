import io
import unittest
from unittest.mock import patch

from PIL import Image

from analyzer.evidence import PLANTY_ALERT
from analyzer.printed_claim import has_printed_planty, printed_planty_warning, same_printed_claim
from analyzer.printed_logo import read_planty_logo


# Each string contains the recognizer output from an English-first and a
# Thai-first pass on a frame. The Thai spelling and line breaks below occur in the original ad.
PACK = "Planty\nlife\nbody cream"
INTRO = "จะเสริมเนื้อเยื่อกระดูกและ\nกระดูกอ่อน\nทันที\nหยุดการอักเสบ"


class PrintedClaimTests(unittest.TestCase):
    def test_quote_keeps_spelling_spacing_and_source(self):
        finding = printed_planty_warning(PACK + "\n" + INTRO, PACK + "\n✓ จะเสริมเนื้อเยื่อกระดูกและ กระดูกอ่อน",
                                         distinct_frames=True)
        self.assertEqual(finding["state"], "warning")
        self.assertEqual(finding["scope"], "printed-claim")
        self.assertEqual(finding["printedQuote"], "จะเสริมเนื้อเยื่อกระดูกและ กระดูกอ่อน")
        self.assertEqual(finding["source"], PLANTY_ALERT)
        self.assertEqual(finding["transcript"], "")

    def test_common_claim_when_other_lines_change(self):
        finding = printed_planty_warning(PACK + "\n" + INTRO, "แพลนตี้ไลฟ์\nหยุดการอักเสบ", distinct_frames=True)
        self.assertEqual(finding["printedQuote"], "หยุดการอักเสบ")

    def test_actual_small_screen_ocr_keeps_only_complete_visible_promise(self):
        start = PACK + "\nบรรเทาอาการปวด\nในข้อต่อ\nการติดเชื้อ"
        end = PACK + "\nบรรเทาอาการปวด\nในข้อต่อ"
        finding = printed_planty_warning(start, end, distinct_frames=True)
        self.assertEqual(finding["printedQuote"], "บรรเทาอาการปวด")

    def test_independent_name_and_same_complete_claim_required(self):
        full = PACK + "\n" + INTRO
        self.assertIsNone(printed_planty_warning(full, full, distinct_frames=False))
        for weak in [PACK, INTRO, "Planty\nbody cream\n" + INTRO, "Replanty Life\n" + INTRO,
                     "Pilanty\nbody cream\n" + INTRO, PACK + "\nทำลาย\nการติดเชื้อ",
                     PACK + "\nเสริมเนื้อเยื่อกระดูกและ", PACK + "\nอาการอักเสบ",
                     PACK + "\nช่วยบำรุงผิวและหยุดการอักเสบ"]:
            with self.subTest(weak=weak):
                self.assertIsNone(printed_planty_warning(weak, full, distinct_frames=True))
                self.assertIsNone(printed_planty_warning(full, weak, distinct_frames=True))
        self.assertTrue(has_printed_planty(PACK))
        self.assertFalse(has_printed_planty("Planty Lifestyle"))
        self.assertTrue(same_printed_claim(INTRO, INTRO))
        self.assertFalse(same_printed_claim(INTRO, "เตือน\n" + INTRO))

    def test_denial_reporting_and_conflicting_products_abstain(self):
        full = PACK + "\n" + INTRO
        for context in ["ไม่จริง", "ห้าม", "เตือน", "กล่าวอ้าง", "ข่าวลวง", "จริงหรือ", "Fact check",
                        "FDA findings", "advertised claim", "?", "SARA", "SIDEGRA 100 mg", "ALLERGIN"]:
            with self.subTest(context=context):
                self.assertIsNone(printed_planty_warning(full, context + "\n" + full, distinct_frames=True))
                self.assertIsNone(printed_planty_warning(context + "\n" + full, full, distinct_frames=True))

    def test_logo_words_must_be_adjacent(self):
        jpeg = io.BytesIO()
        Image.new("RGB", (600, 300), "white").save(jpeg, "JPEG")
        # Both words are elsewhere on the original frame. Only an independently
        # legible “life” inside the neighboring crop can complete the logo.
        first = [("planty", .58, .60, .11, .04), ("life", .1, .1, .12, .04)]
        for small, expected in [([], ""), ([("life", .1, .2, .3, .2)], "Planty Life")]:
            with patch("analyzer.printed_logo._words", side_effect=[first, small]) as read:
                self.assertEqual(read_planty_logo(jpeg.getvalue(), []), expected)
                self.assertEqual(read.call_args_list[0].args[0].size, (600, 300))
                self.assertEqual(read.call_args_list[1].args[0].width, 290)
