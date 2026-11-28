"""Read Thai FDA records using the observed product name or Thai food serial only."""

import copy
import re
import ssl
import time
import unicodedata
from datetime import datetime, timezone
from functools import lru_cache
from http.client import HTTPException
from html.parser import HTMLParser
from urllib.parse import urlencode
from urllib.request import HTTPRedirectHandler, HTTPSHandler, Request, build_opener


FOOD_RECORD = "https://porta.fda.moph.go.th/FDA_SEARCH_ALL/PRODUCT/FRM_PRODUCT_FOOD.aspx"
ALERT_SEARCH = "https://safetyalert.fda.moph.go.th/"
PUBLIC_SEARCH = "https://food.fda.moph.go.th/"
FOOD_SERIAL = re.compile(r"(?<![\w-])([0-9]{2}-[0-9]-[0-9]{5}-[0-9]-[0-9]{4})(?![\w-])")
MAX_BYTES = 512 * 1024
# These full names locate a candidate official page. All displayed fields come
# from the FDA response. A short name observed in a stream cannot establish the variant.
CANDIDATE_SERIALS = {
    "vistra magnesium bisglycinate": "1310044950241",
    "vistra magnesium bisolycinate": "1310044950241",  # Observed live OCR, candidate only.
    "vistra magnesium bisglycinate plus": "1310044950241",
    "วิสทร้า แมกนีเซียม บิสไกลซิเนต": "1310044950241",
    "วิสทร้า แมกนีเซียม บิสไกลซิเนต พลัส": "1310044950241",
}


class _NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None  # A redirect or service interstitial cannot corroborate a product.


def _fetch(url):
    opener = build_opener(_NoRedirect(), HTTPSHandler(context=ssl.create_default_context()))
    req = Request(url, headers={"Accept": "text/html", "User-Agent": "SureKon/1.0 (Thai product evidence)"})
    with opener.open(req, timeout=3.5) as response:
        if response.headers.get_content_type() != "text/html":
            raise ValueError("Unexpected FDA response")
        declared = response.headers.get("Content-Length")
        payload = response.read(MAX_BYTES + 1)
    if len(payload) > MAX_BYTES or (declared is not None and int(declared) != len(payload)):
        raise ValueError("Unexpected FDA response length")
    return payload.decode("utf-8-sig")


def _read_page(url, parser):
    html = _fetch(url)
    try:
        parser.feed(html)
        parser.close()
    except AssertionError as exc:
        # HTMLParser reports unknown marked sections in malformed HTML as assertions.
        raise ValueError("Malformed FDA markup") from exc
    return parser


class _FoodPage(HTMLParser):
    def __init__(self):
        super().__init__()
        self.fields = {}
        self.key = None

    def handle_starttag(self, tag, attrs):
        key = dict(attrs).get("id", "")
        if tag == "span" and key.startswith("ContentPlaceHolder1_lbl_"):
            self.key = key.removeprefix("ContentPlaceHolder1_lbl_")
            self.fields[self.key] = ""

    def handle_endtag(self, tag):
        if tag == "span":
            self.key = None

    def handle_data(self, data):
        if self.key:
            self.fields[self.key] += data


class _AlertPage(HTMLParser):
    """Read the heading and table in the FDA's server-rendered search results."""
    def __init__(self):
        super().__init__()
        self.depth = 0
        self.headings = []
        self.heading = None
        self.has_table = False
        self.rows = 0
        self.in_body = False

    def handle_starttag(self, tag, attrs):
        if tag == "div" and (self.depth or "search-content" in dict(attrs).get("class", "").split()):
            self.depth += 1
        if not self.depth:
            return
        if tag == "h3":
            self.heading = []
        elif tag == "tbody":
            self.in_body = self.has_table = True
        elif tag == "tr" and self.in_body:
            self.rows += 1

    def handle_data(self, data):
        if self.heading is not None:
            self.heading.append(data)

    def handle_endtag(self, tag):
        if tag == "div" and self.depth:
            self.depth -= 1
        elif tag == "h3" and self.heading is not None:
            self.headings.append("".join(self.heading).strip())
            self.heading = None
        elif tag == "tbody":
            self.in_body = False

    def count(self, query):
        for heading in self.headings:
            match = re.fullmatch(r'["“]\s*(.*?)\s*["”]\s*ผลลัพธ์การค้นหา\s+([\d,]+)\s+รายการ', heading)
            if self.has_table and not self.in_body and not self.depth and match and normalized_product_name(match[1]) == normalized_product_name(query):
                count = int(match[2].replace(",", ""))
                if bool(count) == bool(self.rows):
                    return count
        raise ValueError("Unrecognized FDA search results")


def normalized_product_name(value):
    text = unicodedata.normalize("NFKC", value).casefold()
    text = re.sub(r"\s*\((?:dietary supplement product|ผลิตภัณฑ์เสริมอาหาร)\)\s*$", "", text)
    return " ".join(text.split())


def _source(url, title, thai, accessed=True):
    day = datetime.now(timezone.utc).date().isoformat() if accessed else ""
    return {"url": url, "title": title, "titleTh": thai, "date": day}


def _result(status, source, en, th, **extra):
    return {"status": status, "source": source, "detailEn": en, "detailTh": th, **extra}


def _food_lookup(query, number, url):
    page = _read_page(url, _FoodPage())
    if page.key is not None:
        raise ValueError("Incomplete FDA product fields")
    f = {k: v.strip() for k, v in page.fields.items()}
    source = _source(url, "Thai FDA food record · checked", "อย. · ตรวจทะเบียนอาหารเมื่อ")
    # An unknown serial comes back either as "----" or echoed with every record field empty.
    blank = all(key in f and not f[key] for key in ("thai", "eng", "type", "lcnstatus0"))
    if (f.get("fdpdtno") == "----" and f.get("thai") == "" and f.get("eng") == "") or (
            blank and f.get("fdpdtno", "").replace("-", "") == number):
        return _result("no_match", source, "The Thai FDA returned no food record for that serial. The seller’s claim remains unverified.",
                       "ระบบของ อย. ไม่พบข้อมูลอาหารตามเลขนี้ จึงยังยืนยันคำกล่าวของผู้ขายไม่ได้")
    if (not FOOD_SERIAL.fullmatch(f.get("fdpdtno", "")) or f["fdpdtno"].replace("-", "") != number
            or not (f.get("thai") or f.get("eng")) or not f.get("lcnstatus0") or not f.get("type")):
        raise ValueError("Missing or inconsistent FDA food record")
    record = {"number": f["fdpdtno"], "nameTh": f.get("thai", ""), "nameEn": f.get("eng", ""),
              "category": f["type"], "status": f["lcnstatus0"]}
    names = {normalized_product_name(record["nameTh"]), normalized_product_name(record["nameEn"])} - {""}
    observed_name = FOOD_SERIAL.sub("", query).strip(" -")
    exact = bool(observed_name and normalized_product_name(observed_name) in names)
    display_en = record["nameEn"] or record["nameTh"]
    display_th = record["nameTh"] or record["nameEn"]
    return _result("record", source,
                   f"Thai FDA record {record['number']} lists {display_en}. Compare the full name and number on the pack. This record cannot establish the claimed benefit or authenticate this package.",
                   f"ทะเบียน อย. เลข {record['number']} ระบุ {display_th} โปรดเทียบชื่อเต็มและเลขบนฉลาก ข้อมูลทะเบียนยังยืนยันสรรพคุณที่อ้างหรือความแท้ของสินค้าชิ้นนี้ไม่ได้",
                   record=record, exactName=exact)


# The agency publishes the food-detail page per serial and a separate safety-notice
# search by name. Keep those result types distinct; a notice count is not a verdict.
@lru_cache(maxsize=128)
def _lookup(query, minute):
    del minute  # Bounds reuse in a continuously playing session, including after service failures.
    numbers = set(FOOD_SERIAL.findall(query))
    if len(numbers) > 1:
        return _result("ambiguous", _source(PUBLIC_SEARCH, "Thai FDA product search", "อย. · ค้นหาผลิตภัณฑ์", False),
                       "Several food serials are visible. Show one package and its full label.",
                       "พบเลขสารบบอาหารหลายเลข กรุณาแสดงชื่อและฉลากของผลิตภัณฑ์ทีละชิ้น")
    number = next(iter(numbers)).replace("-", "") if numbers else CANDIDATE_SERIALS.get(normalized_product_name(query))
    url = (FOOD_RECORD + "?" + urlencode({"fdpdtno": number}) if number
           else ALERT_SEARCH + "?" + urlencode({"s": query, "ppp": 10, "page": 1}))
    try:
        if number:
            return _food_lookup(query, number, url)
        table = _read_page(url, _AlertPage())
        hits = table.count(query)
        source = _source(url, "Thai FDA safety-notice search · checked", "อย. · ค้นประกาศเตือนภัยเมื่อ")
        if hits:
            return _result("ambiguous", source,
                           f"The Thai FDA safety-notice search returned {hits} result(s) for “{query}”. Which product or lot they concern remains unverified. Ask for the full label.",
                           f"ระบบค้นประกาศเตือนภัยของ อย. พบ {hits} รายการสำหรับ “{query}” ยังยืนยันไม่ได้ว่าตรงกับสินค้าหรือรุ่นใด กรุณาขอดูฉลากเต็ม",
                           resultCount=hits)
        return _result("no_match", source,
                       f"The Thai FDA safety-notice search returned no results for “{query}”. This search cannot confirm the seller’s claim or the package’s authenticity.",
                       f"ระบบค้นประกาศเตือนภัยของ อย. ไม่พบผลสำหรับ “{query}” ยังยืนยันคำกล่าวของผู้ขายหรือความแท้ของสินค้าชิ้นนี้ไม่ได้",
                       resultCount=0)
    except (OSError, HTTPException, ValueError):
        return _result("unavailable", _source(url, "Open the Thai FDA lookup", "เปิดหน้าสืบค้นของ อย.", False),
                       "The Thai FDA lookup could not be completed. The product and the seller’s claim remain unverified.",
                       "ขณะนี้ตรวจข้อมูลจาก อย. ไม่สำเร็จ ยังยืนยันตัวสินค้าหรือคำกล่าวของผู้ขายไม่ได้")


def check_live_sources(product_query, *, claim_text=""):
    """Send only the locally extracted product identifier to an official lookup."""
    del claim_text
    # Bare retail barcodes are not Thai FDA food-serial observations.
    if (not isinstance(product_query, str) or product_query.isdigit()
            or not re.fullmatch(r"[A-Za-z0-9ก-๙][A-Za-z0-9ก-๙ ()/-]{1,94}[A-Za-z0-9ก-๙)]", product_query)):
        return _result("insufficient", _source(PUBLIC_SEARCH, "Thai FDA product search", "อย. · ค้นหาผลิตภัณฑ์", False),
                       "A clearer product name or Thai food serial is needed to check an official record.",
                       "กรุณาขอดูชื่อผลิตภัณฑ์หรือเลขสารบบอาหารให้ชัด เพื่อตรวจข้อมูลกับ อย.")
    return copy.deepcopy(_lookup(product_query, int(time.monotonic() // 60)))
