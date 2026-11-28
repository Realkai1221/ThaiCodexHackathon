import unittest

from analyzer.evidence import assess


class EvidenceTests(unittest.TestCase):
    cream = "PLANTY LIFE\nBody Cream"
    sara = "SARA\nPARACETAMOL 500 mg\n1A 821/43"
    joint = "คนขายบอกว่า ครีมตัวนี้รักษาโรคข้อได้ค่ะ"
    dose = "บนฉลากเขียนว่า พาราเซตามอล ห้าร้อยมิลลิกรัมค่ะ"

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
