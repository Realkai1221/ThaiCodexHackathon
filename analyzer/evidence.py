"""Match observations from one capture against two dated Thai regulatory records."""

import re
import unicodedata


PLANTY_ALERT = {
    "title": "Thai Anti-Fake News Center · Thai FDA findings",
    "titleTh": "ศูนย์ต่อต้านข่าวปลอม · ข้อมูลจาก อย.",
    "date": "2026-11-24",
    "url": "https://www.antifakenewscenter.com/ผลิตภัณฑ์สุขภาพ/planty-life/",
}
SARA_RECORD = {
    "title": "Thai FDA drug registration 1A 821/43",
    "titleTh": "อย. · ทะเบียนยา 1A 821/43",
    "date": "2025-06-30",
    "url": "https://ndi.fda.moph.go.th/drug_detail/index/?rcno=4300821&rctype=1A&register=MUEgODIxLzQz",
}


def normalise(text):
    text = unicodedata.normalize("NFKC", text).lower().replace("\u0e4d\u0e32", "ำ")
    return text.translate(str.maketrans("๐๑๒๓๔๕๖๗๘๙", "0123456789")).replace("\u200b", "")


PLANTY_NAME = re.compile(r"(?<![a-z])planty[\s-]*life(?![a-z])|แพลนตี้\s*ไลฟ์")
SARA_NAME = re.compile(r"(?<![a-z0-9])sara(?![a-z0-9])|ซาร่า")
REGISTRATION = re.compile(r"(?<![a-z0-9])1\s*a\s*821\s*/\s*43(?![0-9])")
JOINT_CLAIM = re.compile(
    r"(?:รักษา|บำบัด)(?:โรค(?:ข้อ|กระดูก)|(?:อาการ)?ปวด(?:ข้อ|กระดูก)|ข้อ(?:เสื่อม|อักเสบ))"
    r"|(?:treats?|cures?|heals?)\s+(?:(?:bone\s+and\s+)?joint\s+(?:disease|disorders?|pain)|arthritis)"
)
NEGATION = re.compile(
    r"ไม่|ห้าม|เตือน|เกินจริง|ข่าวปลอม|จริงหรือ|ไหม|หรือเปล่า|\?"
    r"|\b(?:not|no|never|cannot|can't|doesn't|don't|avoid|misleading|false|warning|unproven|whether)\b"
)
HEALTH_CLAIM = re.compile(r"รักษา|บำบัด|หายขาด|แก้ปวด|ลดไข้|\b(?:cures?|treats?|heals?|relieves?)\b")
PRODUCT_SUBJECT = re.compile(r"ครีม|ผลิตภัณฑ์|ตัวนี้|สินค้านี้|planty|\b(?:this|cream|product)\b")
INGREDIENT = r"(?:paracetamol|พาราเซตามอล|พาราเซตามอน)"
STRENGTH = r"(?:500|ห้าร้อย)(?:mg\.?|มก\.?|มิลลิกรัม|มิลลิกราม|milligrams?)"
DOSE_CUE = re.compile(r"(?<![\d.])(?:500|ห้าร้อย)\s*(?:มิลลิกร[ัร]ม|มก\.?|mg\b|milligrams?\b)")
PRINTED_STRENGTH = re.compile(r"(?<![\d.])(\d+(?:\.\d+)?)\s*(?:mg\b|มก\.?|มิลลิกรัม)")
PRINTED_REGISTRATION = re.compile(r"(?<![a-z\d])(\d[a-z]\s*\d+\s*/\s*\d+)(?!\d)")
# A green sign requires a standalone label reading. Extra efficacy claims,
# additional strengths or negations cannot be confirmed by an identity record.
LABEL_PREFIX = (
    r"(?:(?:บน|ที่|ใน|ตาม)?ฉลาก(?:ยา)?(?:เขียน|ระบุ|บอก)?(?:ไว้)?(?:ว่า)?|"
    r"ระบุ(?:ไว้)?ว่า|(?:ตัวนี้|อันนี้|ยานี้|คือ|มี|ตัวยา|ขนาด|ซาร่า|ยา|มัน)|"
    r"(?:the|this|label|says|reads|contains|is|sara|tablet|tablets|of))*"
)
AMOUNT_PREFIX = r"(?:ขนาด|ปริมาณ|ความแรง|strength|of)*"
LABEL_READING = re.compile(LABEL_PREFIX + INGREDIENT + AMOUNT_PREFIX + STRENGTH
                           + r"(?:ต่อ(?:หนึ่ง|1)?เม็ด|pertablet|ครับ|ค่ะ|คะ|นะ|จ้ะ|จ้า|นะคะ)*")


def assess(transcript, label_text, start_label):
    """A finding requires identity evidence at both ends of this audio window."""
    speech = normalise(transcript)
    # Thai ASR word spacing varies. Keep English word boundaries for negation and intent.
    # Preserve decimal points between digits (5.00 mg must never become 500 mg).
    compact = re.sub(r"[\s,:;!\-]+|(?<!\d)\.|\.(?!\d)", "", speech)
    label = normalise(label_text)
    start = normalise(start_label)
    planty = bool(PLANTY_NAME.search(label))
    sara = bool(SARA_NAME.search(label))
    start_planty = bool(PLANTY_NAME.search(start))
    start_sara = bool(SARA_NAME.search(start))
    joint = bool(JOINT_CLAIM.search(compact) or JOINT_CLAIM.search(speech))
    label_reading = bool(LABEL_READING.fullmatch(compact))
    printed_strengths = PRINTED_STRENGTH.findall(label)
    printed_records = PRINTED_REGISTRATION.findall(label)
    consistent_sara = (
        sara and start_sara and not (planty or start_planty) and REGISTRATION.search(label)
        and all(REGISTRATION.fullmatch(number) for number in PRINTED_REGISTRATION.findall(start))
        and all(float(strength) == 500 for strength in PRINTED_STRENGTH.findall(start))
        and re.search(INGREDIENT, label) and re.search(STRENGTH, re.sub(r"\s+", "", label))
        and all(float(strength) == 500 for strength in printed_strengths)
        and all(REGISTRATION.fullmatch(number) for number in printed_records)
    )
    decision = dict(
        state="quiet", titleTh="กำลังฟัง", titleEn="Monitoring",
        detailTh="", detailEn="", source=None, transcript=transcript, labelText=label_text,
    )

    if NEGATION.search(speech):
        return decision
    if joint and PRODUCT_SUBJECT.search(speech) and planty and start_planty and not (sara or start_sara):
        decision.update(
            state="warning", titleTh="มีคำเตือนจาก อย.", titleEn="Official warning",
            detailTh="อย. ระบุว่า Planty Life เป็นครีมบำรุงผิว และเตือนว่าคำโฆษณารักษาโรคข้อและกระดูกเกินจริง",
            detailEn="The Thai FDA identified Planty Life as a skin-care body cream and warned about its advertised bone and joint treatment claims.",
            source=PLANTY_ALERT,
        )
    elif label_reading and consistent_sara:
        decision.update(
            state="match", titleTh="พาราเซตามอล 500 มก. ตรงทะเบียน", titleEn="Paracetamol 500 mg matches the record",
            detailTh="ทะเบียนยาซาร่าระบุว่ามีพาราเซตามอล 500 มิลลิกรัมต่อเม็ด ข้อมูลที่ตรงกันคือตัวยาและความแรงที่ผู้ขายกล่าวถึง",
            detailEn="The SARA record lists paracetamol 500 mg per tablet. The ingredient and strength just stated match that record.",
            source=SARA_RECORD,
        )
    elif joint or HEALTH_CLAIM.search(speech) or DOSE_CUE.search(speech) or label_reading or re.search(INGREDIENT, compact) or (
        (planty or sara) and re.search(r"โรค|มิลลิกรัม|\d+\s*mg\b", speech)
    ):
        decision.update(
            state="unknown", titleTh="ยังยืนยันไม่ได้", titleEn="Unable to verify",
            detailTh="ข้อมูลในช่วงนี้ยังจับคู่คำกล่าวและฉลากกับหลักฐานที่ตรวจสอบได้ไม่ครบ",
            detailEn="The visible label and spoken claim could not both be matched to a reviewed record. Check a clearer label or consult the official source.",
        )
    return decision
