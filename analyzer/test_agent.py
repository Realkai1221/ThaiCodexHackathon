"""AI investigator rules and server. No network or API key: the model is faked.
Run from the repository root: python3 -m unittest analyzer.test_agent -v"""

import json
import threading
import unittest
from http.server import ThreadingHTTPServer
from unittest import mock
from urllib import error, request

from analyzer import agent, agent_api

IMAGE = "data:image/jpeg;base64,/9j/4AAQ"


def seen(name="", brand="", form="unknown", sold_as="unknown", numbers=(), ingredients=(), claims=(), lots=()):
    return {"product_name": name, "brand": brand, "product_form": form, "sold_as": sold_as,
            "printed_numbers": list(numbers), "printed_lots": list(lots),
            "ingredients": [{"name": n, "strength": s} for n, s in ingredients],
            "claims": [{"quote": q, "type": t} for q, t in claims], "label_legible": True, "notes": ""}


def run(observation, transcript="", search=None, page=""):
    search = search or {"finding": "NONE", "th": "", "en": "", "citations": []}
    return agent.investigate(IMAGE, transcript, "", api_key="test", model="fake",
                             identify_fn=lambda *a: observation, search_fn=lambda *a: dict(search),
                             fetch=lambda url: page)


class Rules(unittest.TestCase):
    def test_reviewed_alert_wins_and_skips_search(self):
        r = run(seen("Planty Life", form="cream_or_cosmetic", claims=[("รักษาข้ออักเสบ", "treat")]),
                "ครีมนี้ใช้รักษาข้ออักเสบได้ค่ะ", search={"finding": "NONE", "citations": []})
        self.assertEqual(r["state"], "warning")
        self.assertEqual(r["record"], "planty-life")
        self.assertIn("skipped", r["steps"][2])

    def test_alert_found_by_number(self):
        r = run(seen(numbers=["10-1-26261-5-0252"]))
        self.assertEqual((r["state"], r["record"], r["matchedBy"]), ("warning", "black-magic-plus", "number"))

    def test_counterfeit_notices_resolve_only_exact_product_and_lot_locally(self):
        search = mock.Mock(side_effect=AssertionError("an exact local match must skip web search"))
        for name, lot in [("ALLERGIN SYRUP", "L2511035"), ("SIDEGRA 100 mg", "A665200")]:
            with self.subTest(name=name):
                r = agent.investigate(IMAGE, api_key="test", identify_fn=lambda *a: seen(name, lots=[lot]),
                                      search_fn=search)
                self.assertEqual((r["state"], r["matchedBy"]), ("warning", "product and lot"))
                self.assertIn(lot, r["detailEn"])
                self.assertIn("safetyalert.fda.moph.go.th", r["sources"][0]["url"])
                self.assertTrue(r["sources"][0]["date"])
        search.assert_not_called()

    def test_partial_counterfeit_identifiers_search_without_issuing_a_brand_wide_warning(self):
        page = "Thai FDA notice for SIDEGRA 100 mg, lot A665200."
        for name, lots in [("SIDEGRA 100 mg", []), ("SIDEGRA 100 mg", ["A6652001"]),
                           ("SIDEGRA 100 mg", ["A665200", "XX"]), ("SIDEGRA 50 mg", ["A665200"]),
                           ("SIDEGRA", ["A665200"])]:
            with self.subTest(name=name, lots=lots):
                search = mock.Mock(return_value={"finding": "WARNING", "en": "Official warning", "th": "",
                                                 "citations": [{"url": "https://safetyalert.fda.moph.go.th/notification/sidegra-a665200"}]})
                r = agent.investigate(IMAGE, transcript="The lot is A665200", api_key="test",
                                      identify_fn=lambda *a: seen(name, brand="SIDEGRA", sold_as="medicine", lots=lots),
                                      search_fn=search, fetch=lambda _: page)
                search.assert_called_once()
                self.assertEqual(r["state"], "unknown")
                self.assertTrue(r["sources"])

    def test_counterfeit_web_page_naming_an_unindexed_brand_needs_scope_review(self):
        cite = {"finding": "WARNING", "en": "FDA warned", "th": "", "citations": [
            {"url": "https://safetyalert.fda.moph.go.th/notification/example", "title": "Notice"}]}
        r = run(seen("Example Medicine", sold_as="medicine"), search=cite,
                page="Thai FDA counterfeit alert for Example Medicine, for lot ABC123.")
        self.assertEqual(r["state"], "unknown")
        self.assertEqual(r["sources"][0]["url"], cite["citations"][0]["url"])

    def test_registration_match_and_mismatch(self):
        ok = run(seen("SARA", form="tablet_or_capsule", sold_as="medicine", numbers=["1A 821/43"],
                      ingredients=[("Paracetamol", "500 mg")]))
        self.assertEqual(ok["state"], "match")
        self.assertIn("skipped", ok["steps"][2])
        self.assertIn("not that this pack is genuine", ok["detailEn"])
        bad = run(seen("SARA", numbers=["1A 821/43"], ingredients=[("Paracetamol", "1000 mg")]))
        self.assertEqual(bad["state"], "mismatch")
        self.assertIn("skipped", bad["steps"][2])

    def test_supplement_number_sold_as_medicine(self):
        r = run(seen("Herbal capsules", form="tablet_or_capsule", sold_as="medicine", numbers=["12-1-00000-1-0000"],
                     claims=[("รักษาเบาหวานหายขาด", "treat")]), "กินแล้วรักษาเบาหวานหายขาด")
        self.assertEqual(r["state"], "concern")
        self.assertIn("cemc.fda.moph.go.th/press-release/261", r["sources"][0]["url"])

    def test_unknown_drug_number_gets_official_link(self):
        r = run(seen("Some tablet", numbers=["2A 99/60"]))
        self.assertEqual(r["state"], "unknown")
        self.assertTrue(r["sources"][-1]["url"].startswith("https://ndi.fda.moph.go.th/drug_detail/index/?rcno=6000099&rctype=2A"))

    def test_search_warning_needs_a_confirmed_official_page(self):
        cite = {"finding": "WARNING", "th": "อย. เตือน", "en": "FDA warned",
                "citations": [{"url": "https://cemc.fda.moph.go.th/press-release/999", "title": "x"}]}
        confirmed = run(seen("Wonder Herb"), search=cite, page="ประกาศ อย. ผลิตภัณฑ์ Wonder Herb โฆษณาเกินจริง")
        self.assertEqual(confirmed["state"], "warning")
        unconfirmed = run(seen("Wonder Herb"), search=cite, page="ข่าวอื่นที่ไม่เกี่ยวข้อง")
        self.assertNotEqual(unconfirmed["state"], "warning")

    def test_invented_quotes_are_dropped(self):
        r = run(seen("Cream", form="cream_or_cosmetic", claims=[("รักษามะเร็ง", "treat")]), "ราคาเก้าสิบเก้าบาท")
        self.assertEqual(r["steps"][0]["observation"]["claims"], [])
        self.assertEqual(r["state"], "quiet")

    def test_pill_without_number_asks_for_it(self):
        r = run(seen(form="tablet_or_capsule", claims=[("รักษาได้ทุกโรค", "cure_all")]), "รักษาได้ทุกโรค")
        self.assertEqual((r["state"], r["titleEn"]), ("unknown", "No FDA number visible"))

    def test_guards(self):
        with self.assertRaises(agent.AgentError):
            agent.investigate(IMAGE, api_key="")
        with self.assertRaises(agent.AgentError):
            agent.investigate("data:text/html;base64,AAAA", api_key="test")

    def test_helpers(self):
        sara = agent.parse_numbers(["Reg. No. 1A 821/43"])[0]
        self.assertEqual(agent.official_record_link(sara), agent.SOURCES["sara"]["url"])
        self.assertTrue(agent.is_official("https://cemc.fda.moph.go.th/x"))
        self.assertFalse(agent.is_official("https://fda.moph.go.th.evil.example/x"))
        self.assertEqual([n["kind"] for n in agent.parse_numbers(["39-1-05865-5-0141", "1012626150252"])], ["food", "plain13"])


class Server(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server = ThreadingHTTPServer(("127.0.0.1", 0), agent_api.Handler)
        cls.base = f"http://127.0.0.1:{cls.server.server_port}"
        threading.Thread(target=cls.server.serve_forever, daemon=True).start()

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()

    def call(self, path, body=None, origin=None):
        headers = {"Content-Type": "application/json", **({"Origin": origin} if origin else {})}
        data = json.dumps(body).encode() if body is not None else None
        try:
            with request.urlopen(request.Request(self.base + path, data=data, headers=headers), timeout=5) as r:
                return r.status, r.read()
        except error.HTTPError as exc:
            return exc.code, exc.read()

    def test_page_samples_and_health(self):
        self.assertEqual(self.call("/agent/")[0], 200)
        self.assertEqual(self.call("/agent/samples/scene-2.jpg")[0], 200)
        self.assertEqual(self.call("/agent/../agent.py")[0], 404)
        self.assertEqual(json.loads(self.call("/health")[1])["status"], "ready")

    def test_medicine_notices_link_and_shared_assets(self):
        self.assertIn(b'href="/site/notices.html"', self.call("/agent/")[1])
        for asset in ("notices.html", "notices.js", "styles.css", "check.css", "check.html", "index.html"):
            self.assertEqual(self.call("/site/" + asset)[0], 200, asset)
        data = json.loads(self.call("/site/data/counterfeit-notices.json")[1])
        self.assertIn("allergin-syrup-l2511035", [n["id"] for n in data["notices"]])
        self.assertEqual(self.call("/site/../analyzer/agent.py")[0], 404)

    def test_investigate_route(self):
        with mock.patch.object(agent_api, "investigate", return_value={"state": "quiet"}):
            self.assertEqual(self.call("/api/agent/investigate", {"image": IMAGE}), (200, b'{"state": "quiet"}'))
            self.assertEqual(self.call("/api/agent/investigate", {"image": IMAGE}, origin="https://evil.example")[0], 403)
        with mock.patch.object(agent_api, "investigate", side_effect=agent.AgentError("Set OPENAI_API_KEY")):
            self.assertEqual(self.call("/api/agent/investigate", {"image": IMAGE})[0], 400)


if __name__ == "__main__":
    unittest.main()
