"""Match observations from one capture against dated Thai regulatory records."""

import re
import unicodedata


PLANTY_ALERT = {
    "title": "Thai Anti-Fake News Center · Thai FDA findings",
    "titleTh": "ศูนย์ต่อต้านข่าวปลอม · ข้อมูลจาก อย.",
    "date": "2026-11-24",
    "url": "https://www.antifakenewscenter.com/ผลิตภัณฑ์สุขภาพ/planty-life/",
}
PLANTY_CLAIM_REVIEW = {
    "titleTh": "คำกล่าวเรื่องบำบัดโรคขัดกับข้อมูลของ อย.",
    "titleEn": "The spoken treatment claim conflicts with Thai FDA findings",
    "detailTh": "ผู้พูดระบุชื่อ Planty Life และอ้างว่าบำบัดอาการหรือโรคของข้อหรือกระดูกได้ "
                "อย. ระบุว่าเป็นครีมบำรุงผิวและชี้ว่าคำโฆษณานี้เกินจริง ผลนี้ครอบคลุมเฉพาะคำกล่าวที่ได้ยิน",
    "detailEn": "The speaker names Planty Life and claims it can treat a bone or joint condition. "
                "The Thai FDA identified it as a body cream and found these advertising claims exaggerated. "
                "This review covers the named claim in the audio.",
    "source": PLANTY_ALERT,
}
SARA_RECORD = {
    "title": "Thai FDA drug registration 1A 821/43",
    "titleTh": "อย. · ทะเบียนยา 1A 821/43",
    "date": "2025-06-30",
    "url": "https://ndi.fda.moph.go.th/drug_detail/index/?rcno=4300821&rctype=1A&register=MUEgODIxLzQz",
}
LOT_ALERTS = {
    "A665200": {
        "product": "SIDEGRA 100 mg",
        "observationTh": "อย. ระบุว่ากล่องยาปลอมที่ตรวจพบไม่มีเลขกำกับตรงรอยติดกาวด้านใน",
        "observationEn": "The Thai FDA reported a missing serial number on the glued inner flap of the counterfeit carton it inspected.",
        "source": {
            "title": "Thai FDA · SIDEGRA 100 mg counterfeit alert",
            "titleTh": "อย. · ประกาศเฝ้าระวังยาปลอม SIDEGRA 100 mg",
            "date": "2026-07-02",
            "url": "https://safetyalert.fda.moph.go.th/notification/sidegra-a665200",
        },
    },
    "L2511035": {
        "product": "ALLERGIN SYRUP",
        "observationTh": "อย. ระบุว่าห้องปฏิบัติการตรวจไม่พบคลอร์เฟนิรามีนมาลีเอต ซึ่งเป็นตัวยาที่ระบุบนฉลากของยาน้ำตัวอย่าง",
        "observationEn": "The Thai FDA reported that lab tests found no chlorpheniramine maleate, the listed active ingredient, in the sampled syrup.",
        "source": {
            "title": "Thai FDA · ALLERGIN SYRUP counterfeit alert",
            "titleTh": "อย. · ประกาศเฝ้าระวังยาปลอม ALLERGIN SYRUP",
            "date": "2026-07-02",
            "url": "https://safetyalert.fda.moph.go.th/notification/allergin-syrup-l2511035",
        },
    },
}


def normalise(text):
    text = unicodedata.normalize("NFKC", text).lower().replace("\u0e4d\u0e32", "ำ")
    return text.translate(str.maketrans("๐๑๒๓๔๕๖๗๘๙", "0123456789")).replace("\u200b", "")


PLANTY_NAME = re.compile(r"(?<![a-z])planty[\s-]*life(?![a-z])|แพลนตี้\s*ไลฟ์")
PRINTED_PLANTY_NAME = re.compile(r"(?<![a-z0-9])planty[\s-]*life(?![a-z0-9])"
                                 r"|(?<![ก-๙a-z0-9])แพลนตี้\s*ไลฟ์(?![ก-๙a-z0-9])")
SPOKEN_PLANTY = r"(?:แพนตี้ไลฟ์|แพลนตี้ไลฟ์|plantylife)"
# Accept a whole affirmative Thai utterance. The recorded introduction repeats
# the brand as subject after asking its name. Other surrounding speech is out of scope.
NAMED_PLANTY_TREATMENT = re.compile(
    rf"(?:{SPOKEN_PLANTY}คืออะไร[.,…]?)?{SPOKEN_PLANTY}"
    r"(?:(?:เป็น|คือ)(?:ครีม|กรีน)(?:สมุนไพร)?(?:ที่)?(?:ช่วย|ใช้)?|(?:ช่วย|ใช้)?)"
    r"(?:บำบัด|รักษา)(?:อาการปวดข้อ(?:และโรคกระดูก)?|โรคกระดูก(?:และข้อ)?|โรคข้อ(?:และกระดูก)?|ข้ออักเสบ|ข้อเสื่อม)"
    r"(?:ได้)?(?:ค่ะ|ครับ|นะคะ|นะครับ)?[.!。]*"
)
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
LOT_BRAND = re.compile(r"(?<![a-z0-9])(sidegra|allergin)(?![a-z0-9])")
SYRUP_NAME = re.compile(r"(?<![a-z0-9])allergin\s+syrup(?![a-z0-9])")
LOT_NUMBER = re.compile(
    r"(?:(?<![a-z0-9])(?:lot|batch)(?:\s*(?:number|no\.?))?(?![a-z])|รุ่นการผลิต|เลขที่ผลิต)"
    r"[\s:#.)\-]*(?=[a-z0-9]{4})(?=[a-z0-9]*\d)([a-z0-9]+(?:[-_./][a-z0-9]+)*)"
)
LOT_LIKE_CODE = re.compile(r"(?<![a-z0-9])[a-z]\d{5,}(?:[a-z0-9]|[-_./][a-z0-9]+)*")
LABEL_DOSE = re.compile(
    r"(?<![a-z0-9.])\d+(?:\.\d+)?\s*(?:mg|mcg|μg|g|มก\.?|มิลลิกรัม|กรัม)(?![a-z0-9])"
    r"(?:\s*/\s*(?:\d+(?:\.\d+)?)?\s*[a-zก-๙]+\.?)?"
)
SIDEGRA_DOSE = re.compile(r"100\s*(?:mg|มก\.?|มิลลิกรัม)")
ALLERGIN_DOSE = re.compile(r"2\s*(?:mg|มก\.?|มิลลิกรัม)\s*/\s*5\s*(?:ml|มล\.?|มิลลิลิตร)")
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


def alerted_lot(label):
    """Read a single explicitly marked lot from an unambiguous product label."""
    if PLANTY_NAME.search(label) or SARA_NAME.search(label):
        return None
    lots = set(LOT_NUMBER.findall(label))
    if len(lots) != 1 or set(LOT_LIKE_CODE.findall(label)) != lots:
        return None
    lot = lots.pop()
    brands = set(LOT_BRAND.findall(label))
    doses = LABEL_DOSE.findall(label)
    if lot == "a665200" and brands == {"sidegra"} and doses and all(SIDEGRA_DOSE.fullmatch(dose) for dose in doses):
        return lot.upper()
    if lot == "l2511035" and brands == {"allergin"} and SYRUP_NAME.search(label):
        if all(ALLERGIN_DOSE.fullmatch(dose) for dose in doses):
            return lot.upper()
    return None


def assess(transcript, label_text, start_label, *, mixed_scene=False):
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

    if LOT_BRAND.search(label) or LOT_BRAND.search(start):
        if mixed_scene:
            return decision
        # This finding concerns the visible label even when the speaker is simply reading it.
        lot = alerted_lot(label)
        if lot and alerted_lot(start) == lot:
            record = LOT_ALERTS[lot]
            product = record["product"]
            decision.update(
                state="warning", alertLot=lot, titleTh=f"เลขรุ่น {lot} ตรงกับประกาศเตือน อย.",
                titleEn=f"Lot {lot} matches a Thai FDA alert",
                detailTh=f"ฉลากในคลิปแสดง {product} เลขรุ่น {lot} ตรงกับประกาศเตือนยาปลอม "
                         f"{record['observationTh']} การยืนยันว่าเป็นของแท้ต้องตรวจตัวผลิตภัณฑ์เพิ่มเติม",
                detailEn=f"The label shows {product} lot {lot}, listed in a counterfeit alert. "
                         f"{record['observationEn']} Checking whether this pack is genuine requires inspecting it.",
                source=record["source"],
            )
        else:
            decision.update(
                state="unknown", titleTh="ยังยืนยันเลขรุ่นไม่ได้", titleEn="Unable to verify this lot",
                detailTh="ชื่อยาและเลขรุ่นที่เห็นในช่วงนี้ยังเทียบกับประกาศเตือนของ อย. ได้ไม่ครบ",
                detailEn="The product and lot visible in this passage could not be reliably matched to a reviewed Thai FDA alert.",
            )
        return decision
    if NEGATION.search(speech):
        return decision
    named_claim = (not (sara or start_sara) and PRINTED_PLANTY_NAME.search(label)
                   and NAMED_PLANTY_TREATMENT.fullmatch(re.sub(r"\s+", "", speech)))
    if mixed_scene:
        # A cut breaks label continuity. Only the explicitly named, corroborated
        # utterance can be compared with the source in this window.
        if named_claim:
            decision.update(PLANTY_CLAIM_REVIEW, state="warning", scope="spoken-claim")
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
        if named_claim:
            decision["claimReview"] = PLANTY_CLAIM_REVIEW
    return decision
