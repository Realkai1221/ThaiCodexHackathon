"""Compare a clearly printed SARA ingredient and tablet strength with the registry."""

import re

from .evidence import (LABEL_DOSE, LOT_BRAND, NEGATION, PLANTY_NAME, PRINTED_REGISTRATION,
                       REGISTRATION, SARA_RECORD, normalise)


BRAND = r"(?:sara|ซาร่า)"
FIELD = (r"(?:paracetamol[ \t]+tablets?[ \t]+500[ \t]*mg|"
         r"paracetamol[ \t]+500[ \t]*mg[ \t]+per[ \t]+tablet|"
         r"พาราเซตามอล[ \t]*500[ \t]*(?:มิลลิกรัม|มก\.?)[ \t]*ต่อเม็ด)")
# Adjacent brand and ingredient/strength lines must be legible on the same frame.
PRINTED = re.compile(r"^[ \t]*" + BRAND + r"(?:[ \t]+|[ \t]*\n[ \t]*)" + FIELD + r"[ \t]*$", re.M)
DOSE = re.compile(r"500\s*(?:mg|มก\.?|มิลลิกรัม)")
CONFLICT = re.compile(r"\b(?:ibuprofen|aspirin|caffeine|codeine|diclofenac|tramadol|chlorpheniramine|"
                      r"panadol|tylenol|vitamin|plus|without|except|fake|counterfeit|syrup|liquid|combination)\b|"
                      r"ไอบูโพรเฟน|แอสไพริน|คาเฟอีน|โคเดอีน|วิตามิน|ผสม|ยาน้ำ|ปลอม|\+")
# An unrelated, clearly named second tablet formula prevents attribution to just SARA.
OTHER_TABLETS = re.compile(r"^[ \t]*([a-z]+)[ \t]+(?:tablets?[ \t]+)?\d+[ \t]*(?:mg|mcg|g)\b", re.M)


def printed_fields(label):
    if not isinstance(label, str):
        return None
    # Keep the OCR's actual words and capitalization for the result, even though matching
    # uses compatibility normalization. Inspect the whole frame for contradictory fields.
    lines = label.splitlines()
    normal = "\n".join(normalise(line) for line in lines)
    match = PRINTED.search(normal)
    if not match or NEGATION.search(normal) or CONFLICT.search(normal) or PLANTY_NAME.search(normal) or LOT_BRAND.search(normal):
        return None
    if any(not DOSE.fullmatch(value) for value in LABEL_DOSE.findall(normal)):
        return None
    if any(not REGISTRATION.fullmatch(value) for value in PRINTED_REGISTRATION.findall(normal)):
        return None
    # Real OCR sometimes garbles repeated prints on one strip. A second *legible* line
    # naming another formulation is ambiguous; unrecognizable lines cannot corroborate.
    for ingredient in OTHER_TABLETS.findall(normal):
        if ingredient != "paracetamol":
            return None
    start = normal.count("\n", 0, match.start())
    end = start + match.group().count("\n") + 1
    return "\n".join(lines[start:end]).strip()


def label_review(text):
    return {
        "titleTh": "ฉลากระบุพาราเซตามอล 500 มก. ต่อเม็ด ตรงกับข้อมูลทะเบียนยา",
        "titleEn": "Printed paracetamol 500 mg per tablet matches a Thai registry entry",
        "detailTh": "อ่านชื่อซาร่า ตัวยาพาราเซตามอล และความแรง 500 มิลลิกรัมต่อเม็ดได้จากภาพ "
                    "ข้อมูลส่วนนี้ตรงกับทะเบียนยาที่อ้างอิง การเปรียบเทียบนี้ครอบคลุมเฉพาะตัวยาและความแรงบนฉลาก",
        "detailEn": "The visible SARA label and the cited Thai drug record both list paracetamol 500 mg "
                    "per tablet. This comparison covers the printed ingredient and strength only.",
        "labelText": text, "source": SARA_RECORD,
    }


def compare_neighbors(anchor, neighbors, read_label, cache):
    def observe(frame):
        if frame not in cache:
            cache[frame] = printed_fields(read_label(frame))
        return cache[frame]

    time, frame = anchor
    text = observe(frame)
    if not text:
        return None
    for other_time, other_frame in neighbors:
        if other_frame != frame and observe(other_frame):
            return {"startMs": min(time, other_time), "endMs": max(time, other_time),
                    **label_review(text)}
    return None
