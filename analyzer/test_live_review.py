import json
import unittest
from unittest.mock import Mock

from analyzer.checker import WindowChecker
from analyzer.evidence import assess
from analyzer.live_review import review_live_product
from analyzer.server import create_app
from analyzer.test_upload_integration import EXTENSION, call


NAME = "Example Magnesium Plus"
NUMBER = "13-1-12345-5-1234"
RECORD = {"number": NUMBER, "nameEn": NAME + " (Dietary Supplement Product)", "nameTh": "", "status": "คงอยู่"}
SOURCE = {"url": "https://porta.fda.moph.go.th/", "title": "Thai FDA"}
STATEMENT = "เลขสารบบอาหาร " + NUMBER
BENEFIT = "สูตรนี้ช่วยเรื่องการนอนและการผ่อนคลาย"


class LiveProductReviewTests(unittest.TestCase):
    def evaluate(self, speech, first, last, *, reviewed=None, record=RECORD):
        lookup = Mock(return_value={"status": "record", "source": SOURCE, "record": record,
                                    "detailTh": "ยังยืนยันสรรพคุณไม่ได้", "detailEn": "The benefit remains unverified."})
        finding = assess(speech if reviewed is None else reviewed, last, first)
        return review_live_product(finding, (speech, last, first), lookup=lookup), lookup

    def test_benefit_is_amber_even_with_a_registered_name_and_number(self):
        label = NAME + "\n" + NUMBER
        result, lookup = self.evaluate(BENEFIT, label, label)
        lookup.assert_called_once_with(NUMBER)
        self.assertEqual((result["state"], result["sourceStatus"], result["scope"]), ("unknown", "record", "live-product"))
        self.assertEqual((result["source"], result["observedProduct"], result["transcript"]), (SOURCE, NAME, BENEFIT))
        result, _ = self.evaluate("อาหารเสริมนะ ถ้ามีอาหารเข้าไปแล้วเนี่ยเขาจะทำงานได้ดีกว่าค่ะ", label, label)
        self.assertTrue(result["healthClaimHeard"])

    def test_green_verifies_only_a_complete_field_statement_and_corresponding_active_label(self):
        label = NAME + "\n" + NUMBER.replace("-", " ")
        finding, lookup = self.evaluate(STATEMENT, label, label)
        lookup.assert_called_once_with(NUMBER)
        self.assertEqual((finding["state"], finding["titleEn"]), ("match", "Printed registration number matches"))
        for speech, first, last, reviewed, record in [
            (STATEMENT, label, label, "", RECORD),
            (STATEMENT + " จึงช่วยให้นอนหลับ", label, label, None, RECORD),
            (STATEMENT, "Other Magnesium\n" + NUMBER, label, None, RECORD),
            (STATEMENT, label, label, None, {**RECORD, "status": "ยกเลิก"}),
            (STATEMENT, label, label, None, {**RECORD, "number": "13-1-12345-5-1235"}),
        ]:
            with self.subTest(speech=speech, first=first, record=record):
                self.assertEqual(self.evaluate(speech, first, last, reviewed=reviewed, record=record)[0]["state"], "unknown")

    def test_only_corroborated_name_is_sent_when_there_is_no_serial(self):
        finding, lookup = self.evaluate(BENEFIT, NAME + "\n@shopper", NAME + "\nhttps://example.com")
        lookup.assert_called_once_with(NAME)
        self.assertEqual(finding["state"], "unknown")
        _, lookup = self.evaluate("แบรนด์ Acmetana สูตรนี้ช่วยเรื่องการนอน", "Acmetana", "Acmetana")
        lookup.assert_called_once_with("Acmetana")
        for label, query in (("VISTRA", "VISTRA"), ("", "")):
            result, lookup = self.evaluate("วิสทร้าช่วยให้นอนหลับ", label, label)
            lookup.assert_called_once_with(query)
            self.assertTrue(result["healthClaimHeard"])
            self.assertEqual(result["state"], "unknown")

    def test_unrelated_chatter_stays_quiet_while_an_unidentified_health_product_gets_amber(self):
        for speech in ("ราคาเก้าร้อยบาท", "I would like to sleep"):
            result, lookup = self.evaluate(speech, "@shopper", "@shopper")
            self.assertEqual(result["state"], "quiet")
            lookup.assert_not_called()
        result, lookup = self.evaluate(BENEFIT, "New Magnesium", "Other Vitamin")
        lookup.assert_called_once_with("")
        self.assertEqual((result["state"], result["observedProduct"]), ("unknown", ""))

    def test_unreadable_counterfeit_lot_preserves_its_specific_guidance(self):
        result, lookup = self.evaluate(BENEFIT, "SIDEGRA", "SIDEGRA")
        lookup.assert_not_called()
        self.assertEqual(result["titleEn"], "Unable to verify this lot")


class LiveSourceRouteTests(unittest.IsolatedAsyncioTestCase):
    async def test_opt_in_capability_busy_source_and_scene_boundaries(self):
        app = create_app()
        reader = Mock(model_name="test", ocr_name="test")
        reader.recognize.return_value = ("", "", "")
        reader.recognize_live.return_value = (("", "", ""), (BENEFIT, NAME, NAME))
        app.state.checker = WindowChecker(reader)
        _, data = await call(app, "/health")
        self.assertIs(json.loads(data)["liveSources"], True)
        files = b"".join(b'--test\r\nContent-Disposition: form-data; name="' + name + b'"; filename="clip"\r\n\r\nx\r\n'
                         for name in (b"audio", b"startFrame", b"frame"))

        async def post(*flags):
            fields = b"".join(b'--test\r\nContent-Disposition: form-data; name="' + name + b'"\r\n\r\ntrue\r\n'
                              for name in flags)
            status, data = await call(app, "/analyze", method="POST", body=files + fields + b"--test--\r\n",
                                      headers={"origin": EXTENSION, "content-type": "multipart/form-data; boundary=test"})
            self.assertEqual(status, 200, data)
            return json.loads(data)

        async with app.state.checker._source_slot:
            result = await post(b"liveSources")
        self.assertEqual((result["state"], result["sourceStatus"]), ("unknown", "unavailable"))
        self.assertEqual((await post())["state"], "quiet")
        self.assertEqual((await post(b"mixedScene", b"liveSources"))["state"], "quiet")
        reader.recognize_live.assert_called_once()
        self.assertEqual(reader.recognize.call_count, 2)
