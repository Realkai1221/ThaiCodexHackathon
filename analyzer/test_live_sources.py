import unittest
from http.client import IncompleteRead
from unittest.mock import patch
from urllib.parse import parse_qs, urlsplit

from analyzer import live_sources as sources


def food_page(number, en, th, status="คงอยู่"):
    fields = {"fdpdtno": number, "eng": en, "thai": th, "type": "ผลิตภัณฑ์เสริมอาหาร", "lcnstatus0": status}
    return "".join(f'<span id="ContentPlaceHolder1_lbl_{key}">{value}</span>' for key, value in fields.items())


def alert_page(name, count, rows):
    return (f'<div class="search-content"><h3>“{name}” ผลลัพธ์การค้นหา {count} รายการ</h3>'
            f'<table><tbody>{"<tr><td>...</td></tr>" * rows}</tbody></table></div>')


class LiveSourcesTests(unittest.TestCase):
    def setUp(self):
        sources._lookup.cache_clear()
        self.addCleanup(sources._lookup.cache_clear)
        self.fetch = self.enterContext(patch.object(sources, "_fetch"))

    def test_vistra_record_is_read_from_the_agency_and_candidate_is_not_exact(self):
        self.fetch.return_value = food_page("13-1-00449-5-0241", "Vistra Magnesium bisglycinate plus (Dietary Supplement Product)",
                                           "วิสทร้า แมกนีเซียม บิสไกลซิเนต พลัส (ผลิตภัณฑ์เสริมอาหาร)")
        for name, exact in [("VISTRA MAGNESIUM BISOLYCINATE", False), ("Vistra Magnesium Bisglycinate", False),
                            ("วิสทร้า แมกนีเซียม บิสไกลซิเนต", False), ("วิสทร้า แมกนีเซียม บิสไกลซิเนต พลัส", True),
                            ("Vistra Magnesium Bisglycinate Plus", True), ("13-1-00449-5-0241", False)]:
            with self.subTest(name=name):
                result = sources.check_live_sources(name, claim_text="a private claim about sleep")
                self.assertEqual(result["status"], "record")
                self.assertEqual(result["exactName"], exact)
                self.assertEqual(result["record"]["status"], "คงอยู่")
                self.assertIn("cannot establish the claimed benefit", result["detailEn"])
                self.fetch.assert_called_with(sources.FOOD_RECORD + "?fdpdtno=1310044950241")
                self.assertEqual(result["source"]["url"], self.fetch.call_args.args[0])

    def test_new_products_use_their_own_printed_number_and_exact_name(self):
        number = "12-3-12345-6-7890"
        self.fetch.return_value = food_page(number, "Example Brand Vitamin C", "ผลิตภัณฑ์ตัวอย่าง")
        result = sources.check_live_sources("Example Brand Vitamin C " + number)
        self.assertTrue(result["exactName"])
        self.assertEqual(result["record"]["number"], number)
        self.fetch.assert_called_once_with(sources.FOOD_RECORD + "?fdpdtno=1231234567890")
        mismatch = sources.check_live_sources("Example Brand Vitamin D " + number)
        self.assertFalse(mismatch["exactName"])

    def test_by_name_search_is_limited_to_notices_and_contains_no_claim(self):
        for name, count, expected in [("DATISSIN SYRUP", 5, "ambiguous"), ("ผลิตภัณฑ์ใหม่", 0, "no_match"),
                                      ("VISTRA MAGNESIUM", 0, "no_match")]:
            with self.subTest(name=name):
                self.fetch.return_value = alert_page(name, count, count)
                result = sources.check_live_sources(name, claim_text="seller-speech-never-sent")
                self.assertEqual(result["status"], expected)
                self.assertEqual(result["resultCount"], count)
                self.assertNotIn("record", result)
                self.assertIn("safety-notice", result["detailEn"])
                url = urlsplit(self.fetch.call_args.args[0])
                self.assertEqual(url.scheme, "https")
                self.assertEqual(url.hostname, "safetyalert.fda.moph.go.th")
                self.assertEqual(parse_qs(url.query), {"s": [name], "page": ["1"], "ppp": ["10"]})

    def test_unrelated_or_damaged_responses_are_not_search_misses(self):
        malformed = [("<html>Service unavailable</html>", "New Brand"),
                     ("<![unexpected marked section]>", "New Brand"),
                     (alert_page("Different Brand", 0, 0), "New Brand"),
                     (alert_page("New Brand", 0, 0).split("</tbody>")[0], "New Brand"),
                     (alert_page("New Brand", 2, 0), "New Brand"),
                     (food_page("13-1-00449-5-0999", "A different product", ""), "13-1-00449-5-0241"),
                     ('<span id="ContentPlaceHolder1_lbl_fdpdtno">----</span>', "13-1-00449-5-0241")]
        for html, query in malformed:
            with self.subTest(html=html):
                sources._lookup.cache_clear()
                self.fetch.return_value = html
                result = sources.check_live_sources(query)
                self.assertEqual(result["status"], "unavailable")
                self.assertEqual(result["source"]["date"], "")
                self.assertNotIn("record", result)

    def test_missing_serial_error_and_ambiguous_identifiers_have_distinct_outcomes(self):
        self.fetch.return_value = food_page("----", "", "")
        missing = sources.check_live_sources("00-0-00000-0-0000")
        self.assertEqual(missing["status"], "no_match")
        self.assertIn("no food record for that serial", missing["detailEn"])
        # The agency also echoes an unknown serial with every record field empty.
        sources._lookup.cache_clear()
        self.fetch.return_value = "".join(f'<span id="ContentPlaceHolder1_lbl_{key}">{value}</span>' for key, value in
                                          {"fdpdtno": "13-1-99999-1-0001", "typecd": "นำเข้า", "type": "", "thai": "",
                                           "eng": "", "lcnstatus0": ""}.items())
        self.assertEqual(sources.check_live_sources("13-1-99999-1-0001")["status"], "no_match")
        for exc in (TimeoutError(), IncompleteRead(b""), UnicodeDecodeError("utf-8", b"\xff", 0, 1, "bad byte")):
            sources._lookup.cache_clear()
            self.fetch.side_effect = exc
            failed = sources.check_live_sources("Example Name")
            self.assertEqual(failed["status"], "unavailable")
            self.assertNotIn("record", failed)
        self.fetch.reset_mock()
        for query in ("https://bad.invalid", "s=Name&bad=1", "1310044950241", "Product\nextra", "", None):
            self.assertEqual(sources.check_live_sources(query)["status"], "insufficient")
        multi = sources.check_live_sources("12-3-12345-6-7890 12-3-12345-6-7891")
        self.assertEqual(multi["status"], "ambiguous")
        self.fetch.assert_not_called()

    def test_repeated_windows_share_bounded_lookup_without_sharing_mutable_results(self):
        self.fetch.return_value = alert_page("Product Name", 0, 0)
        with patch.object(sources.time, "monotonic", side_effect=[62, 64, 126]):
            first = sources.check_live_sources("Product Name")
            first["source"]["url"] = "mutated"
            second = sources.check_live_sources("Product Name")
            self.assertNotEqual(second["source"]["url"], "mutated")
            self.assertEqual(self.fetch.call_count, 1)
            sources.check_live_sources("Product Name")
            self.assertEqual(self.fetch.call_count, 2)
