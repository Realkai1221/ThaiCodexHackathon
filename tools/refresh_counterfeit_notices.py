"""Compare the public Thai FDA ยาปลอม search with the reviewed catalogue.

    python3 tools/refresh_counterfeit_notices.py

Review each reported publication and its attachments before editing the JSON.
The report is read-only. The index's dates and URLs can be compared automatically;
changes inside a notice or its attachments still require a person to review them.
"""

import json
import re
import sys
from datetime import date
from html.parser import HTMLParser
from pathlib import Path
from urllib.error import URLError
from urllib.parse import urlencode, urljoin, urlsplit
from urllib.request import urlopen


ORIGIN = "https://safetyalert.fda.moph.go.th"
CATALOG = Path(__file__).resolve().parents[1] / "dist/data/counterfeit-notices.json"
# These two FDA publications concern veterinary products. New results are left for review.
VETERINARY = {ORIGIN + "/notification/nexgard", ORIGIN + "/notification/bravecto"}
MONTHS = "ม.ค. ก.พ. มี.ค. เม.ย. พ.ค. มิ.ย. ก.ค. ส.ค. ก.ย. ต.ค. พ.ย. ธ.ค.".split()


def publication_url(href):
    url = urlsplit(urljoin(ORIGIN, href))
    if (url.scheme != "https" or url.netloc != "safetyalert.fda.moph.go.th"
            or not re.fullmatch(r"/notification/[^/]+/?", url.path)):
        raise ValueError(f"Unexpected publication URL: {href}")
    return ORIGIN + url.path.rstrip("/")


def publication_date(value):
    day, month, year = value.split()
    year = int(year)
    # The index abbreviates Buddhist Era dates, e.g. 02 ก.ค. 69 for 2 July 2026.
    if year < 100:
        year += 2500
    if year >= 2400:
        year -= 543
    return date(year, MONTHS.index(month) + 1, int(day)).isoformat()


class SearchPage(HTMLParser):
    """Read the count and result rows from the FDA's server-rendered search table."""

    def __init__(self):
        super().__init__()
        self.depth = 0
        self.heading = []
        self.in_heading = self.in_body = self.has_body = False
        self.headers = []
        self.cells = self.cell = None
        self.href = ""
        self.rows = []

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == "div" and (self.depth or "search-content" in attrs.get("class", "").split()):
            self.depth += 1
        if not self.depth:
            return
        if tag == "h3":
            self.in_heading = True
        elif tag == "tbody":
            self.in_body = self.has_body = True
        elif tag == "th":
            self.cell = []
        elif self.in_body and tag == "tr":
            self.cells, self.href = [], ""
        elif self.cells is not None and tag == "td":
            self.cell = []
        elif self.cell is not None and tag == "a":
            self.href = attrs.get("href", "")

    def handle_data(self, text):
        if self.in_heading:
            self.heading.append(text)
        if self.cell is not None:
            self.cell.append(text)

    def handle_endtag(self, tag):
        if not self.depth:
            return
        if tag == "div":
            self.depth -= 1
        elif tag == "h3":
            self.in_heading = False
        elif tag == "th" and self.cell is not None:
            self.headers.append("".join(self.cell).strip())
            self.cell = None
        elif tag == "td" and self.cell is not None:
            self.cells.append("".join(self.cell).strip())
            self.cell = None
        elif tag == "tr" and self.cells is not None:
            self.rows.append((self.cells, self.href))
            self.cells = None
        elif tag == "tbody":
            self.in_body = False


def search_page(number):
    url = ORIGIN + "/?" + urlencode({"s": "ยาปลอม", "ppp": 50, "page": number})
    with urlopen(url, timeout=30) as response:
        if urlsplit(response.url).netloc != urlsplit(ORIGIN).netloc:
            raise ValueError("The Thai FDA search redirected to a different site.")
        return response.read().decode("utf-8")


def publications(load=search_page):
    indexed = {}
    examined = 0
    total = None
    number = 1
    while total is None or examined < total:
        page = SearchPage()
        page.feed(load(number))
        page.close()
        count = re.search(r"ผลลัพธ์การค้นหา\s+([\d,]+)\s+รายการ", "".join(page.heading))
        if (not count or not page.has_body
                or page.headers[1:5] != ["ชื่อเรื่อง", "กลุ่มเนื้อหา", "หมวดหมู่", "วันที่เผยแพร่"]):
            raise ValueError(f"Unreadable FDA search table on page {number}.")
        reported = int(count[1].replace(",", ""))
        if total is not None and reported != total:
            raise ValueError("The FDA result count changed during paging. Run the check again.")
        total = reported
        if not page.rows and examined < total:
            raise ValueError(f"Missing FDA results on page {number}.")
        for cells, href in page.rows:
            if len(cells) < 6 or not href:
                raise ValueError(f"Unreadable FDA result on page {number}.")
            if cells[3] != "ยา" or "ยาปลอม" not in cells[1]:
                continue
            url = publication_url(href)
            if url in indexed:
                raise ValueError(f"FDA pagination repeated {url}. Run the check again.")
            indexed[url] = {"title": cells[1], "date": publication_date(cells[4])}
        examined += len(page.rows)
        if examined > total:
            raise ValueError("FDA result count and table disagree.")
        number += 1
    return indexed


def report(reviewed, indexed):
    # One FDA notice can describe several strengths with different affected lots.
    # Compare its publication metadata once, irrespective of those curated rows.
    saved = {}
    for entry in reviewed:
        url = publication_url(entry["url"])
        metadata = (entry["date"], " ".join(entry.get("titleTh", "").split()))
        if saved.setdefault(url, metadata) != metadata:
            raise ValueError(f"Inconsistent publication metadata for {url}.")
    changes = []
    for url, item in sorted(indexed.items()):
        if url in VETERINARY:
            continue
        if url not in saved:
            changes.append(f"NEW (review scope and lots) {item['date']}  {item['title']}  {url}")
        else:
            previous_date, previous_title = saved[url]
            if item["date"] != previous_date:
                changes.append(f"DATE CHANGED {previous_date} -> {item['date']}  {url}")
            if previous_title and " ".join(item["title"].split()) != previous_title:
                changes.append(f"TITLE CHANGED {item['title']}  {url}")
    missing = saved.keys() - indexed.keys()
    changes.extend(f"ABSENT FROM INDEX (retain for review) {url}" for url in sorted(missing))
    veterinary = len(indexed.keys() & VETERINARY)
    return [f"FDA counterfeit-medicine publications: {len(indexed)}",
            f"Reviewed human publications found: {len(indexed.keys() & saved.keys())} of {len(saved)}",
            f"Previously identified veterinary publications: {veterinary}",
            *(changes or ["No additions, missing publications or changes to titles or publication dates."])]


def main():
    try:
        reviewed = json.loads(CATALOG.read_text(encoding="utf-8"))["notices"]
        print("\n".join(report(reviewed, publications())))
    except (OSError, URLError, ValueError, KeyError) as exc:
        print(f"Could not complete the FDA catalogue comparison: {exc}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
