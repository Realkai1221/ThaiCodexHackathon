import io
import json
import os
import unittest
from unittest.mock import patch
from urllib.error import URLError

from analyzer.text_analysis import ExtractionUnavailable, analyze_text


class TextAnalysisTests(unittest.TestCase):
    def check_claim(self, transcript="", text="", label_text=""):
        return analyze_text({"transcript": transcript, "text": text, "label_text": label_text})

    def setUp(self):
        self.settings = patch.dict(os.environ, {"TEXT_ANALYSIS_MODE": "local_rules"})
        self.settings.start()
        self.addCleanup(self.settings.stop)

    def test_named_thai_claim_has_dated_warning_and_three_general_comparisons(self):
        transcript = "ครีมตัวนี้รักษาโรคข้อได้"
        result = self.check_claim(transcript, "Planty Life Body Cream")
        self.assertEqual(result["status"], "warning")
        self.assertEqual(result["transcript"], transcript)
        self.assertEqual(result["product"], "Planty Life")
        self.assertEqual(result["source_date"], "2026-11-24")
        self.assertEqual([r["jurisdiction"] for r in result["regulatory_comparisons"]], ["TH", "US", "GB"])

    def test_named_written_claim_without_transcript(self):
        result = self.check_claim(text="Planty Life treats joint disease.")
        self.assertEqual(result["status"], "warning")
        self.assertEqual(result["input_field"], "text")
        self.assertEqual(result["product_type"], "cosmetic")

    def test_unreadable_product_keeps_guidance_without_product_alert(self):
        result = self.check_claim("This cream treats joint disease.")
        self.assertEqual(result["status"], "unclear")
        self.assertEqual(result["verdict"], "regulatory_concern")
        self.assertTrue(result["needs_clearer_product"])
        self.assertNotIn("source_url", result)
        self.assertEqual(len(result["regulatory_comparisons"]), 3)

    def test_other_products_and_mismatched_topics_do_not_inherit_warning(self):
        for text in (
            "Blue River Cream treats joint disease.",
            "Planty Life cream cures diabetes.",
            "Planty Life cream treats dry skin, River Cream cures arthritis.",
        ):
            with self.subTest(text=text):
                result = self.check_claim(text=text)
                self.assertEqual(result["status"], "unverified")
                self.assertNotIn("source_url", result)

    def test_unrelated_brand_mention_cannot_be_used_as_a_label(self):
        result = self.check_claim(
            "This cream treats joint disease.", "The seller compared it with Planty Life."
        )
        self.assertEqual(result["status"], "unclear")

    def test_conflicting_names_block_product_specific_warning(self):
        result = self.check_claim(
            "Planty Life treats joint disease.", "Product: Blue River", "Planty Life"
        )
        self.assertEqual(result["status"], "unverified")
        self.assertNotIn("source_url", result)

    def test_price_negation_question_and_debunking_do_not_trigger_warning(self):
        for text in (
            "ราคากระปุกละ 199 บาท",
            "ครีมตัวนี้รักษาโรคข้อไม่ได้",
            "Does this cream treat arthritis?",
            "Planty Life treats joint disease is a false claim.",
        ):
            with self.subTest(text=text):
                result = self.check_claim(text=text, label_text="Planty Life")
                self.assertEqual(result["status"], "no_claim")
                self.assertEqual(result["verdict"], "no_health_claim")
                self.assertEqual(result["claims"], [])

    def test_multiple_claims_get_independent_comparisons(self):
        result = self.check_claim(
            "Blue River supplement cures diabetes. Planty Life cream treats arthritis."
        )
        claims = {claim["product"]: claim for claim in result["claims"]}
        self.assertEqual(result["status"], "warning")
        self.assertEqual(claims["Blue River"]["status"], "unverified")
        self.assertEqual(
            claims["Blue River"]["regulatory_comparisons"][1]["comparison"],
            "outside_structure_function_claims",
        )

    def test_hosted_extraction_requires_grounded_quotes_and_never_creates_sources(self):
        quote = "Blue River supplement makes your blood sugar go back to normal forever."
        fake_output = {"claims": [
            {"field": "text", "quote": quote, "claim_type": "disease_claim",
             "product": "Blue River", "product_type": "supplement"},
            {"field": "text", "quote": "Planty Life treats joint disease.",
             "claim_type": "bone_joint_claim", "product": "Planty Life", "product_type": "cosmetic"},
        ]}
        response = {"choices": [{"finish_reason": "stop", "message": {"content": json.dumps(fake_output)}}]}
        with patch.dict(os.environ, {"OPENAI_API_KEY": "test-key"}, clear=True), \
             patch("analyzer.text_analysis.request.urlopen",
                   return_value=io.BytesIO(json.dumps(response).encode())) as send:
            result = self.check_claim(text=quote)
        args, kwargs = send.call_args
        self.assertEqual(args[0].full_url, "https://api.openai.com/v1/chat/completions")
        payload = json.loads(args[0].data)
        self.assertEqual(payload["model"], "gpt-4.1-mini")
        self.assertFalse(payload["store"])
        self.assertGreater(kwargs["timeout"], 0)
        self.assertEqual(result["analysis_mode"], "openai")
        self.assertEqual(len(result["claims"]), 1)
        self.assertEqual(result["status"], "unverified")
        self.assertNotIn("source_url", result)
        self.assertEqual(len(result["regulatory_comparisons"]), 3)

    def test_model_generic_thai_product_uses_supplied_label_for_verdict(self):
        quote = "ครีมตัวนี้รักษาโรคข้อได้"
        for model_product, text, expected_product, expected_status, expected_verdict in (
            ("ครีมตัวนี้", "Planty Life", "Planty Life", "warning", "official_warning"),
            ("ครีม ตัว นี้", "Planty Life", "Planty Life", "warning", "official_warning"),
            ("Planty Life", "Planty Life", "Planty Life", "warning", "official_warning"),
            ("ครีมตัวนี้", "", None, "unclear", "regulatory_concern"),
            ("ครีมตัวนี้", "Product: Blue River", "Blue River", "unverified", "regulatory_concern"),
        ):
            with self.subTest(model_product=model_product, text=text):
                extracted = {"claims": [{
                    "field": "transcript", "quote": quote, "claim_type": "bone_joint_claim",
                    "product": model_product, "product_type": "cosmetic",
                }]}
                response = {"choices": [{
                    "finish_reason": "stop", "message": {"content": json.dumps(extracted)},
                }]}
                with (
                    patch.dict(os.environ, {"OPENAI_API_KEY": "test-key"}, clear=True),
                    patch("analyzer.text_analysis.request.urlopen",
                          return_value=io.BytesIO(json.dumps(response).encode())),
                ):
                    result = self.check_claim(transcript=quote, text=text)
                self.assertEqual(result["product"], expected_product)
                self.assertEqual(result["status"], expected_status)
                self.assertEqual(result["verdict"], expected_verdict)
                self.assertEqual(result["claims"][0]["verdict"], expected_verdict)
                self.assertEqual(result.get("source_date"), "2026-11-24" if expected_status == "warning" else None)

    def test_insufficient_evidence_without_applicable_guidance(self):
        result = self.check_claim(text="Blue River cream moisturizes skin.")
        self.assertEqual(result["status"], "unverified")
        self.assertEqual(result["verdict"], "insufficient_evidence")

    def test_provider_failure_does_not_return_a_regulatory_result(self):
        with (
            patch.dict(os.environ, {"OPENAI_API_KEY": "test-key"}, clear=True),
            patch("analyzer.text_analysis.request.urlopen", side_effect=URLError("test")),
            self.assertLogs(level="WARNING"),
            self.assertRaisesRegex(ExtractionUnavailable, "Claim extraction is unavailable"),
        ):
            self.check_claim(text="Planty Life cream treats joint disease.")

    def test_default_mode_requires_api_key(self):
        with patch.dict(os.environ, {}, clear=True):
            with self.assertRaisesRegex(ExtractionUnavailable, "Set OPENAI_API_KEY"):
                self.check_claim(text="Planty Life cream treats joint disease.")
