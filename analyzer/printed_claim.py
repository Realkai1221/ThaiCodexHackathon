"""Compare a legible printed Planty Life treatment claim with the official finding."""

import re

from .evidence import LOT_BRAND, NEGATION, PLANTY_ALERT, PRINTED_PLANTY_NAME, SARA_NAME, normalise


# The Thai FDA reviewed these specific promises. Require the complete claim in
# its own line(s), so a fragment such as “pain” or “bone tissue” cannot qualify.
CLAIMS = (
    "เสริมเนื้อเยื่อกระดูกและกระดูกอ่อน",
    "บรรเทาอาการปวดและบวมในข้อต่อ",
    "หยุดการอักเสบ",
    "ทำลายการติดเชื้อ",
    "บรรเทาอาการปวด",
)
REPORT_OR_QUALIFIER = re.compile(
    r"อ้าง|โฆษณาเกินจริง|อย่า|หลอก|ชี้แจง|ตรวจสอบ|จริงหรือ|เท็จ|ลวง|คำถาม|กล่าวถึง|ยกตัวอย่าง|"
    r"สำนักงานคณะกรรมการอาหารและยา|อย\.|ศูนย์ต่อต้านข่าวปลอม|"
    r"\b(?:claims?|claimed|says?|fact[ -]?check|debunk\w*|myths?|rumou?rs?|purported|advertised|report\w*|fda)\b"
)


def has_printed_planty(label):
    return bool(PRINTED_PLANTY_NAME.search(normalise(label)))


def _claims(label):
    text = normalise(label)
    if (SARA_NAME.search(text) or LOT_BRAND.search(text)
            or NEGATION.search(text) or REPORT_OR_QUALIFIER.search(text)):
        return {}
    lines = [line.strip(" \t✓✔•·-") for line in label.splitlines() if line.strip()]
    found = {}
    for idx in range(len(lines)):
        # The broadcast may wrap one bullet onto the next line.
        for size in (1, 2):
            quote = " ".join(lines[idx:idx + size])
            compact = re.sub(r"\s+", "", normalise(quote)).removeprefix("จะ")
            if compact in CLAIMS:
                found[compact] = quote
    return found


def same_printed_claim(start_text, end_text):
    """Preflight for additional logo OCR. This alone provides no product identity."""
    return bool(_claims(start_text).keys() & _claims(end_text).keys())


def printed_planty_warning(start_label, end_label, *, distinct_frames):
    """Both distinct frame observations must show the name and the same specific claim."""
    if not distinct_frames or not has_printed_planty(start_label) or not has_printed_planty(end_label):
        return None
    first = _claims(start_label)
    end = _claims(end_label)
    quote = next((end[claim] for claim in CLAIMS if claim in first and claim in end), None)
    if quote is None:
        return None
    return {
        "state": "warning",
        "scope": "printed-claim",
        "titleTh": "ข้อความโฆษณาขัดกับข้อมูลของ อย.",
        "titleEn": "On-screen claim conflicts with Thai FDA findings",
        "detailTh": "อย. ระบุว่า Planty Life เป็นครีมบำรุงผิว และคำโฆษณาสรรพคุณในการรักษาที่ปรากฏบนจอเกินจริง",
        "detailEn": "The Thai FDA identified Planty Life as a skin-care body cream and found this printed treatment claim misleading.",
        "printedQuote": quote,
        "source": PLANTY_ALERT,
        "labelText": end_label,
        "transcript": "",
    }
