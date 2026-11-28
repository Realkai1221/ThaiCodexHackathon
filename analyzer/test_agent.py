"""AI investigator rules and server. No network or API key: the model is faked.
Run from the repository root: python3 -m unittest analyzer.test_agent -v"""

import json
import threading
import unittest
from http.client import IncompleteRead
from http.server import ThreadingHTTPServer
from unittest import mock
from urllib import error, request

from analyzer import agent, agent_api

IMAGE = "data:image/jpeg;base64,/9j/4AAQ"


def seen(name="", brand="", form="unknown", sold_as="unknown", numbers=(), ingredients=(), claims=()):
    return {"product_name": name, "brand": brand, "product_form": form, "sold_as": sold_as,
            "printed_numbers": list(numbers), "ingredients": [{"name": n, "strength": s} for n, s in ingredients],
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

    def test_number_is_a_lead_until_the_product_is_identified(self):
        for name, number, record in [
            ("", "10-1-26261-5-0252", "black-magic-plus"),
            ("Another product", "39-1-05865-5-0141", "ya-phi-bok"),
            ("Unrelated tablets", "1A 821/43", "sara-500"),
        ]:
            with self.subTest(name=name, number=number):
                r = run(seen(name, numbers=[number]))
                self.assertEqual((r["state"], r["record"], r["matchedBy"]), ("unknown", record, "number only"))
                self.assertTrue(r["sources"])
        ambiguous = run(seen("SARA", numbers=["1A 821/43", "2A 99/60"],
                             ingredients=[("Paracetamol", "500 mg")]))
        self.assertEqual(ambiguous["state"], "unknown")
        known = run(seen("Black Magic Plus", numbers=["10-1-26261-5-0252"]))
        self.assertEqual((known["state"], known["record"]), ("warning", "black-magic-plus"))

    def test_sara_record_does_not_verify_missing_fields_units_or_promised_effects(self):
        for ingredients in [[], [("Other ingredient", "500 mg")], [("paracetamol", "500 mcg")],
                            [("paracetamol", "500 mg/ml")]]:
            with self.subTest(ingredients=ingredients):
                r = run(seen("SARA", numbers=["1A 821/43"], ingredients=ingredients))
                self.assertEqual(r["state"], "unknown")
        r = run(seen("SARA", numbers=["1A 821/43"], ingredients=[("paracetamol", "500 mg")],
                     claims=[("รักษาเบาหวาน", "treat")]), "รักษาเบาหวาน")
        self.assertEqual(r["state"], "unknown")

    def test_registration_match_and_mismatch(self):
        ok = run(seen("SARA", form="tablet_or_capsule", sold_as="medicine", numbers=["1A 821/43"],
                      ingredients=[("Paracetamol", "500 mg")]))
        self.assertEqual(ok["state"], "match")
        self.assertIn("not that this pack is genuine", ok["detailEn"])
        bad = run(seen("SARA", numbers=["1A 821/43"], ingredients=[("Paracetamol", "1000 mg")]))
        self.assertEqual(bad["state"], "mismatch")

    def test_conflicting_or_unreadable_labels_keep_reviewed_records_inconclusive(self):
        label = seen("SARA", numbers=["1A 821/43"], ingredients=[("Paracetamol", "500 mg")])
        for observation in [
            {**label, "label_legible": False}, {**label, "product_form": "liquid"},
            seen("Black Magic Plus", numbers=["12-1-00000-1-0000"]),
            seen("Planty Life", form="tablet_or_capsule"), seen("SARA"),
        ]:
            with self.subTest(observation=observation):
                self.assertEqual(run(observation)["state"], "unknown")
        for ingredient, strength in [
            ("paracetamol", "1000 mg"), ("พาราเซตามอล", "500 mg/ml"), ("ibuprofen", "200 mg")
        ]:
            readings = label["ingredients"] + [{"name": ingredient, "strength": strength}]
            with self.subTest(ingredient=ingredient, strength=strength):
                self.assertEqual(run({**label, "ingredients": readings})["state"], "unknown")
                self.assertEqual(run({**label, "ingredients": readings[::-1]})["state"], "unknown")
        matching = label["ingredients"] + [{"name": "พาราเซตามอล", "strength": "500 มก. ต่อเม็ด"}]
        self.assertEqual(run({**label, "ingredients": matching})["state"], "match")

    def test_interrupted_official_page_leaves_the_investigation_inconclusive(self):
        citation = {"url": "https://www.fda.moph.go.th/news/123", "title": "Official page"}
        result = agent.investigate(
            IMAGE, api_key="test", identify_fn=lambda *args: seen("New Brand", sold_as="supplement"),
            search_fn=lambda *args: {"finding": "WARNING", "citations": [citation]},
            fetch=mock.Mock(side_effect=IncompleteRead(b"incomplete response")))
        self.assertEqual(result["state"], "unknown")
        self.assertFalse(result["steps"][2]["citations"][0]["confirmed"])

    def test_supplement_number_sold_as_medicine(self):
        r = run(seen("Herbal capsules", form="tablet_or_capsule", sold_as="medicine", numbers=["12-1-00000-1-0000"],
                     claims=[("รักษาเบาหวานหายขาด", "treat")]), "กินแล้วรักษาเบาหวานหายขาด")
        self.assertEqual(r["state"], "concern")
        self.assertIn("cemc.fda.moph.go.th/press-release/261", r["sources"][0]["url"])

    def test_unknown_drug_number_gets_official_link(self):
        r = run(seen("Some tablet", numbers=["2A 99/60"]))
        self.assertEqual(r["state"], "unknown")
        self.assertTrue(r["sources"][-1]["url"].startswith("https://ndi.fda.moph.go.th/drug_detail/index/?rcno=6000099&rctype=2A"))

    def test_unreviewed_official_page_is_a_source_to_check(self):
        cite = {"finding": "WARNING", "th": "อย. เตือน", "en": "FDA warned",
                "citations": [{"url": "https://cemc.fda.moph.go.th/press-release/999", "title": "x"}]}
        confirmed = run(seen("Wonder Herb"), search=cite, page="ประกาศ อย. ผลิตภัณฑ์ Wonder Herb โฆษณาเกินจริง")
        self.assertEqual(confirmed["state"], "unknown")
        self.assertEqual(confirmed["sources"][0]["url"], cite["citations"][0]["url"])
        self.assertTrue(confirmed["steps"][2]["citations"][0]["confirmed"])
        unconfirmed = run(seen("Wonder Herb"), search=cite, page="ข่าวอื่นที่ไม่เกี่ยวข้อง")
        self.assertEqual(unconfirmed["state"], "unknown")
        self.assertFalse(unconfirmed["steps"][2]["citations"][0]["confirmed"])

    def test_search_leads_do_not_transfer_findings_between_products(self):
        citation = {"url": "https://www.fda.moph.go.th/news/123", "title": "Official page"}
        obs = seen("Magnesium Balance", brand="Health Co", numbers=["2A 99/60"])
        for finding in ("REGISTERED", "WARNING"):
            search = {"finding": finding, "th": "", "en": "", "citations": [citation]}
            for page in ("Health Co Vitamin C registration 2A 99/60 subject to warning",
                         "Health Co Magnesium Balanced registration 2A 99/60 subject to warning",
                         "Health Co Magnesium Balance registration 2A 991/60 subject to warning",
                         "Other brand Magnesium Balance registration 2A 99/60 subject to warning"):
                with self.subTest(finding=finding, page=page):
                    r = run(obs, search=search, page=page)
                    self.assertEqual(r["state"], "unknown")
                    self.assertFalse(r["steps"][2]["citations"][0]["confirmed"])
        registration = {"finding": "REGISTERED", "th": "", "en": "The product cures disease.", "citations": [citation]}
        r = run(obs, search=registration, page="Health Co Magnesium Balance registration 2A 99/60")
        self.assertEqual(r["state"], "unknown")
        self.assertTrue(r["steps"][2]["citations"][0]["confirmed"])
        self.assertIn(citation["url"], [source["url"] for source in r["sources"]])
        self.assertNotIn("cures", r["detailEn"])

    def test_official_mentions_do_not_turn_into_product_verdicts(self):
        observation = seen("Wonder Herb", brand="Well Co", numbers=["2A 99/60"])
        citation = {"url": "https://www.fda.moph.go.th/news/123", "title": "Official notice"}
        for finding, page in [
            ("WARNING", "Well Co Wonder Herb 2A 99/60: No warning was issued. The recall applies to a different product."),
            ("REGISTERED", "Well Co Wonder Herb 2A 99/60: Registration cancelled."),
            ("REGISTERED", "Well Co Wonder Herb 2A 99/60: This pack is not registered."),
        ]:
            with self.subTest(page=page):
                search = {"finding": finding, "th": "", "en": "Unsupported conclusion.", "citations": [citation]}
                r = run(observation, search=search, page=page)
                self.assertEqual(r["state"], "unknown")
                self.assertIn(citation["url"], [source["url"] for source in r["sources"]])
                self.assertNotIn("Unsupported conclusion", r["detailEn"])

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

    def test_investigate_route(self):
        with mock.patch.object(agent_api, "investigate", return_value={"state": "quiet"}):
            self.assertEqual(self.call("/api/agent/investigate", {"image": IMAGE}), (200, b'{"state": "quiet"}'))
            self.assertEqual(self.call("/api/agent/investigate", {"image": IMAGE}, origin="https://evil.example")[0], 403)
        with mock.patch.object(agent_api, "investigate", side_effect=agent.AgentError("Set OPENAI_API_KEY")):
            self.assertEqual(self.call("/api/agent/investigate", {"image": IMAGE})[0], 400)


if __name__ == "__main__":
    unittest.main()
