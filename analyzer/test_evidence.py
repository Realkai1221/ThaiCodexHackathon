import unittest

from analyzer.evidence import assess


class EvidenceTests(unittest.TestCase):
    cream = "PLANTY LIFE\nBody Cream"
    sara = "SARA\nPARACETAMOL 500 mg\n1A 821/43"
    joint = "คนขายบอกว่า ครีมตัวนี้รักษาโรคข้อได้ค่ะ"
    dose = "บนฉลากเขียนว่า พาราเซตามอล ห้าร้อยมิลลิกรัมค่ะ"

    def test_counterfeit_alert_identifies_only_the_product_and_lot_on_screen(self):
        neutral = "ดูเลขรุ่นการผลิตบนฉลากนี้นะคะ"
        for label, lot, path in [
            ("SIDEGRA\n100 mg\nLot No. A665200", "A665200", "sidegra-a665200"),
            ("02 / LOT NUMBER\n8. หมายเลขรุ่น (Batch/lot number):\nA665200\nSIDEGRA 100 mg LOT A665200",
             "A665200", "sidegra-a665200"),
            ("ALLERGIN SYRUP\n2 mg/5 mL\nLOT L2511035", "L2511035", "allergin-syrup-l2511035"),
            ("ALLERGIN SYRUP\nรุ่นการผลิต L2511035", "L2511035", "allergin-syrup-l2511035"),
        ]:
            with self.subTest(label=label):
                finding = assess(neutral, label, label.lower())
                self.assertEqual(finding["state"], "warning")
                self.assertIn(lot, finding["titleTh"])
                self.assertIn(lot, finding["titleEn"])
                self.assertIn("inspecting", finding["detailEn"])
                self.assertEqual(finding["source"]["date"], "2026-07-02")
                self.assertEqual(finding["source"]["url"], "https://safetyalert.fda.moph.go.th/notification/" + path)
                self.assertEqual(finding["labelText"], label)
                self.assertEqual(finding["transcript"], neutral)

    def test_wrong_incomplete_and_mixed_lot_details_cannot_trigger_either_alert(self):
        sidegra = "SIDEGRA 100 mg LOT A665200"
        allergin = "ALLERGIN SYRUP LOT L2511035"
        for end, incomplete in [
            (sidegra, "OTHER 100 mg LOT A665200"), (sidegra, "SIDEGRA LOT A665200"),
            (sidegra, sidegra.replace("100 mg", "50 mg")), (sidegra, sidegra.replace("100 mg", "100 mg/mL")),
            (sidegra, sidegra.replace("LOT", "Order")), (sidegra, sidegra[:-1]),
            (sidegra, sidegra + "1"), (sidegra, sidegra + "-1"), (sidegra, sidegra + " / A665201"),
            (sidegra, sidegra + " LOT A665209"), (sidegra, sidegra + " SARA"),
            (allergin, "ALLERGIN tablets LOT L2511035"), (allergin, allergin.replace("1", "I")),
            (allergin, allergin + " 2 mg/10 mL"), (allergin, allergin + " 2 mcg/5 mL"),
            (allergin, "ALLERGIN SYRUP LOT A665200"), (allergin, allergin + " SIDEGRA"),
        ]:
            with self.subTest(end=end, incomplete=incomplete):
                for first, last in [(end, incomplete), (incomplete, end), (incomplete, incomplete)]:
                    finding = assess("บนฉลากเขียนว่า " + end, last, first)
                    self.assertNotIn(finding["state"], ("warning", "match"))
                    self.assertIsNone(finding["source"])
        self.assertEqual(assess("", sidegra, allergin)["state"], "unknown")

    def test_warning_requires_a_specific_product_and_an_affirmative_claim(self):
        finding = assess(self.joint, self.cream, self.cream)
        self.assertEqual(finding["state"], "warning")
        self.assertEqual(finding["source"]["date"], "2026-11-24")
        for label in ["", "Other Cream", "Planty Lifestyle", self.cream + " " + self.sara]:
            with self.subTest(label=label):
                self.assertEqual(assess(self.joint, label, self.cream)["state"], "unknown")
        for rejected in ["ครีมนี้ไม่สามารถรักษาโรคข้อได้ค่ะ", "รักษาโรคข้อได้ไหม?", "does not treat arthritis"]:
            with self.subTest(rejected=rejected):
                self.assertEqual(assess(rejected, self.cream, self.cream)["state"], "quiet")
        self.assertNotEqual(assess("เรารักษาข้อมูลของคุณ", self.cream, self.cream)["state"], "warning")

    def test_named_spoken_claim_can_be_reviewed_without_identifying_the_item(self):
        actual_speech = "แพนตี้ไลฟ์ คืออะไร แพนตี้ไลฟ์ เป็นกรีนสมุนไพรบำบัดอาการปวดข้อและโรคกระดูก"
        actual_label = "Planty\nlife\nsody cream\nлnty\nbody cream"
        for speech in [actual_speech, "แพลนตี้ไลฟ์ เป็นครีมสมุนไพรบำบัดอาการปวดข้อ"]:
            with self.subTest(speech=speech):
                result = assess(speech, actual_label, "йий\nTuziacia\nATIRL")
                self.assertEqual(result["state"], "unknown")
                self.assertIsNone(result["source"])
                note = result["claimReview"]
                self.assertTrue(all(note[key] for key in ["titleTh", "titleEn", "detailTh", "detailEn"]))
                self.assertEqual(note["source"]["date"], "2026-11-24")
                self.assertTrue(note["source"]["url"].endswith("/planty-life/"))
                self.assertEqual(result["transcript"], speech)

    def test_claim_note_excludes_reported_denied_ambiguous_or_cross_clause_claims(self):
        words = "แพนตี้ไลฟ์เป็นครีมสมุนไพรบำบัดอาการปวดข้อ"
        for speech in [words + "ไม่ได้", words + "หรือไม่", words + "หรือ", words + "จริงไหม", words + "?",
                       "อย่าเชื่อว่า" + words, "เขาอ้างว่า" + words, "มีคนบอกว่า" + words,
                       "ข่าวที่ว่า" + words + "เป็นข่าวเท็จ", "ต่างจาก" + words,
                       "แพนตี้ไลฟ์คืออะไร ครีมอีกยี่ห้อบำบัดอาการปวดข้อ",
                       "แพนตี้ไลฟ์เป็นครีม จบแล้ว ยานี้บำบัดอาการปวดข้อ",
                       "แพนตี้ไลฟ์. เป็นครีมสมุนไพรบำบัดอาการปวดข้อ", "ครีมสมุนไพรบำบัดอาการปวดข้อ"]:
            with self.subTest(speech=speech):
                self.assertNotIn("claimReview", assess(speech, self.cream, "อ่านไม่ได้"))
        for end, start in [("", self.cream), ("Planty Life2", ""), (self.cream, "SARA"), ("Planty Life SARA", ""),
                           (self.cream, "ALLERGIN SYRUP"), ("Planty Life SIDEGRA", "")]:
            with self.subTest(end=end, start=start):
                self.assertNotIn("claimReview", assess(words, end, start))
        self.assertNotIn("claimReview", assess("", words + " " + self.cream, ""))

    def test_limited_label_confirmation(self):
        for statement in [self.dose, "The label says paracetamol 500 mg per tablet.", "พาราเซตามอล ๕๐๐ มก.",
                          "ระบุว่ามีพาราเซตามอล 500 มิลลิกรัมต่อเม็ด"]:
            with self.subTest(statement=statement):
                finding = assess(statement, self.sara, "SARA")
                self.assertEqual(finding["state"], "match")
                self.assertIn("พาราเซตามอล 500 มก.", finding["titleTh"])
                self.assertIn("Paracetamol 500 mg", finding["titleEn"])
                self.assertIn("500 มิลลิกรัมต่อเม็ด", finding["detailTh"])
                self.assertEqual(finding["source"]["date"], "2025-06-30")
        for label in ["", "Other medicine 1A 821/43", "SARA 500 mg 11A 821/43",
                      "SARA 1A 822/43", "SARA 1A 821/43", "SARA ibuprofen 500 mg 1A 821/43",
                      "SARA PARACETAMOL 250 mg 1A 821/43", self.sara + " 1A 822/43"]:
            with self.subTest(label=label):
                self.assertEqual(assess(self.dose, label, self.sara)["state"], "unknown")

    def test_each_endpoint_must_identify_the_same_product(self):
        for start in ["", self.cream, self.cream + "\n" + self.sara, "SARA 1A 822/43", "SARA 250 mg"]:
            with self.subTest(start=start):
                self.assertEqual(assess(self.dose, self.sara, start)["state"], "unknown")
        for start in ["", self.sara, self.cream + "\n" + self.sara]:
            with self.subTest(start=start):
                self.assertEqual(assess(self.joint, self.cream, start)["state"], "unknown")

    def test_conflicting_and_unreviewed_claims_stay_unverified(self):
        for words in ["พาราเซตามอล 250 มิลลิกรัม", "Paracetamol 5.00 mg", self.dose + " ใช้รักษามะเร็ง",
                      "ระบุว่ามีพาราเซตามอล 500 มิลลิกรัมต่อเม็ด และรักษาโรคหัวใจได้",
                      "The label says paracetamol 500 mg and cures diabetes", self.joint]:
            with self.subTest(words=words):
                finding = assess(words, self.sara, self.sara)
                self.assertEqual(finding["state"], "unknown")
                self.assertIsNone(finding["source"])

    def test_silence_and_a_price_do_not_produce_a_finding(self):
        for words in ["", "วันนี้เก้าสิบเก้าบาทค่ะ"]:
            self.assertEqual(assess(words, self.sara, self.cream)["state"], "quiet")


if __name__ == "__main__":
    unittest.main()
