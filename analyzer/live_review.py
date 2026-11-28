"""Choose a product lookup from observed video text and explain what the record supports."""

import re

from .agent import FOOD_NUMBER
from .evidence import HEALTH_CLAIM, LOT_BRAND, normalise
from .recognition import has_health_context
from .live_sources import check_live_sources, normalized_product_name


# Only label-like lines qualify as a product query. A benefit, seller handle,
# price, comment or phone number is never a product name to send to the registry.
LABEL_TERM = re.compile(
    r"อาหารเสริม|ผลิตภัณฑ์เสริมอาหาร|วิตามิน|แม[ก็ก]+นีเซียม|คอลลาเจน|แคลเซียม|แคปซูล|"
    r"โปรไบโอติก|เซรั่ม|โลชั่น|ครีม|สมุนไพร|ยาเม็ด|ยี่ห้อ|ตรา\s|แบรนด์|"
    r"\b(?:supplements?|vitamins?|magnesium|calcium|collagen|probiotics?|coenzyme|zinc|"
    r"omega|capsules?|tablets?|softgels?|syrup|serum|lotion|cream|brand)\b", re.I)
SKIP_LINE = re.compile(
    r"[@:/?=<>]|\+\s*follow|\b(?:official|live|channel|shop|code|sale|limited edition|baht|"
    r"free|coupon|tiktok|youtube|treats?|cures?|helps?|buy|price|today|relaxation|sleep)\b|"
    r"บาท|ติดตาม|สั่งซื้อ|ราคา|ส่วนลด|ช่วย|รักษา|ลดน้ำหนัก|นอนหลับ|ด่วน|ส่งฟรี|\d{6,}", re.I)
NAME_CHARS = re.compile(r"[A-Za-zก-๙0-9][A-Za-zก-๙0-9 .()&’'\-]{2,79}")
CLAIM_FIELD = re.compile(
    r"(?:เลข(?:สารบบอาหาร|อย\.?)|เลขทะเบียนอาหาร|food (?:registration|serial)(?: number)?)"
    r"\s*(?:คือ|is)?\s*([0-9][0-9\s-]+?)(?:\s*(?:ค่ะ|ครับ))?[.! ]*$", re.I)
PRODUCT_IN_SPEECH = re.compile(
    r"ตัวนี้|สินค้านี้|สูตรนี้|แบรนด์|ยี่ห้อ|ผลิตภัณฑ์|ทานตัว|กินตัว|แคปซูล|เม็ดนี้|"
    r"อาหารเสริม|วิตามิน|แม[ก็ก]+นีเซียม|คอลลาเจน|แคลเซียม|ครีม|"
    r"\b(?:this product|these tablets|brand|supplement|vitamin|magnesium|collagen|capsules?)\b", re.I)
BENEFIT_LANGUAGE = re.compile(
    r"ช่วย(?:ให้|เรื่อง|ลด|บำรุง|เสริม|ผ่อนคลาย)|ทำให้|ลด(?:น้ำตาล|น้ำหนัก|ไขมัน)|เสริมภูมิ|"
    r"บรรเทา|หายขาด|(?:ทำงาน|ดูดซึม|ออกฤทธิ์)ได้ดี|ได้ผลดี|"
    r"\b(?:helps?|improves?|reduces?|promotes?|supports?|works? better)\b", re.I)


def _names(label):
    names = []
    for raw in label.splitlines():
        line = " ".join(raw.split())
        lowered = normalise(line)
        term = LABEL_TERM.search(lowered)
        if not term or SKIP_LINE.search(line) or not NAME_CHARS.fullmatch(line):
            continue
        # A lone category or strength makes a poor identifier. A printed
        # brand or formulation must accompany it before it leaves this machine.
        rest = (lowered[:term.start()] + " " + lowered[term.end():]).strip(" -()")
        if not re.search(r"[a-zก-๙]{2,}", rest):
            continue
        names.append(line)
    return names


def _label_numbers(label):
    return {"".join(match.groups()): "-".join(match.groups()) for match in FOOD_NUMBER.finditer(normalise(label))}


def _common_name(first, last):
    starts = [normalise(line) for line in _names(first)]
    ends = _names(last)
    shared = {normalise(line): line for line in ends if normalise(line) in starts}
    if len(shared) == 1:
        return next(iter(shared.values()))
    # Read only what both frames agree on when small type flickers.
    if not shared and len(ends) == len(starts) == 1:
        tokens = []
        for word, other in zip(ends[0].split(), starts[0].split()):
            if normalise(word) != other:
                break
            tokens.append(word)
        prefix = " ".join(tokens)
        if len(tokens) >= 2 and _names(prefix):
            return prefix
    return ""


def _spoken_brand_on_label(speech, first, last):
    # A short name without a category can also be queried when the seller
    # explicitly names the same brand that is independently visible twice.
    repeated = set(first.splitlines()) & set(last.splitlines())
    names = []
    for line in repeated:
        line = line.strip()
        if not re.fullmatch(r"[A-Za-zก-๙]{3,30}(?: [A-Za-zก-๙]{2,20})?", line) or SKIP_LINE.search(line):
            continue
        named = re.search(r"(?:แบรนด์|ยี่ห้อ|ตรา|\bbrand)\s*" + re.escape(line) + r"(?![a-z])", speech, re.I)
        vistra = line.casefold() == "vistra" and re.search(r"วิสทร[า้]+|\bvistra\b", speech, re.I)
        if named or vistra:
            names.append(line)
    return names[0] if len(names) == 1 else ""


def source_busy(_query):
    return {"status": "unavailable", "source": None,
            "detailTh": "ระบบกำลังตรวจข้อมูลอื่น จึงยังยืนยันไม่ได้ ระบบจะตรวจช่วงถัดไปโดยอัตโนมัติ",
            "detailEn": "Another official lookup is in progress. This claim remains unverified. The next segment will be checked automatically."}


def review_live_product(finding, observed, *, lookup=check_live_sources):
    """The open-ended lane can verify a stated register field, never an entire item."""
    speech, end, start = observed
    if finding["state"] == "unknown" and (LOT_BRAND.search(normalise(start)) or LOT_BRAND.search(normalise(end))):
        return finding
    name = _common_name(start, end) or _spoken_brand_on_label(speech, start, end)
    first_ids, last_ids = _label_numbers(start), _label_numbers(end)
    number = next(iter(last_ids)) if len(first_ids) == 1 and first_ids.keys() == last_ids.keys() else ""
    health_speech = has_health_context(speech)
    ambiguous = len(first_ids.keys() | last_ids.keys()) > 1
    benefit = bool(health_speech and (BENEFIT_LANGUAGE.search(speech) or HEALTH_CLAIM.search(speech)))
    addressed_product = health_speech and (benefit or PRODUCT_IN_SPEECH.search(speech) or finding["state"] == "unknown")
    if not (addressed_product or name or number or ambiguous):
        return finding
    # A label with multiple identifiers cannot select a single registry entry.
    if ambiguous:
        query = " ".join(sorted(set(first_ids.values()) | set(last_ids.values()))[:2])
        name = ""
    else:
        query = last_ids[number] if number else name
    report = lookup(query)
    record = report.get("record", {})
    field = CLAIM_FIELD.fullmatch(normalise(speech).strip())
    # Registration can corroborate a narrowly stated number only when the
    # full official name and that same number are visible in both frames.
    first_lines = {normalized_product_name(line.strip()) for line in start.splitlines()}
    both_lines = first_lines.intersection(normalized_product_name(line.strip()) for line in end.splitlines())
    exact_name = any(normalized_product_name(record[key]) in both_lines for key in ("nameTh", "nameEn") if record.get(key))
    matches = bool(speech == finding.get("transcript") and field and number and re.sub(r"\D", "", field[1]) == number
                   and report["status"] == "record" and record.get("number", "").replace("-", "") == number
                   and exact_name and record.get("status") in ("คงอยู่", "active"))
    title_th = "เลขบนฉลากตรงกับทะเบียน อย." if matches else "ยังยืนยันไม่ได้"
    title_en = "Printed registration number matches" if matches else "Unable to verify"
    if matches:
        th = "ชื่อและเลขสารบบอาหารบนฉลากตรงกับข้อมูลของ อย. การตรวจนี้ยืนยันเฉพาะข้อมูลทะเบียน"
        en = "The printed name and food serial number match the FDA entry. This verifies those registration details only."
    else:
        th, en = report["detailTh"], report["detailEn"]
    return {
        "state": "match" if matches else "unknown", "scope": "live-product",
        "titleTh": title_th, "titleEn": title_en, "detailTh": th, "detailEn": en,
        "source": report.get("source"), "sourceStatus": report["status"],
        "observedProduct": name or (last_ids.get(number, "") if not ambiguous else ""),
        "sourceQuery": query, "transcript": speech if health_speech or field else "",
        "labelText": end, "healthClaimHeard": benefit,
    }
