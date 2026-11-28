/* Public claim checker. Pure functions: what the seller said plus what the
   label shows, compared with reviewed Thai records and one FDA rule.
   States follow the live checker: warning, match, unknown, quiet.
   "concern" is a rule finding (no product record, but the claim is one the
   FDA prohibits for that product category). "mismatch" is a registration
   record that contradicts what the seller said. */
(function (root) {
  "use strict";

  const DATA = typeof module !== "undefined" && module.exports
    ? require("./data/records.js")
    : root.CBB_DATA;

  const THAI_DIGITS = "๐๑๒๓๔๕๖๗๘๙";
  function normalise(text) {
    return String(text || "").normalize("NFKC").toLowerCase()
      .replace(/ํา/g, "ำ")
      .replace(/[​-‍﻿]/g, "")
      .replace(/[๐-๙]/g, d => String(THAI_DIGITS.indexOf(d)));
  }
  // Thai speech has no reliable word spacing. Match Thai on a compact form and
  // English on the spaced form. Keep decimal points between digits.
  const compactOf = s => s.replace(/[\s,:;!"'“”‘’()\[\]–—-]+/g, "").replace(/(?<!\d)\.|\.(?!\d)/g, "");

  // Diseases a seller might promise to treat. Bare "ข้อ" counts only after "โรค",
  // so "แก้ข้อสงสัย" (answer a question) is not a treatment claim.
  const CONDITION = "ข้อเสื่อม|ข้ออักเสบ|เข่าเสื่อม|กระดูกพรุน|เบาหวาน|ความดัน(?:โลหิต)?(?:สูง)?|มะเร็ง|เก๊าท์|เกาต์|อัมพาต|อัมพฤกษ์|ไขมันในเลือด|น้ำตาลในเลือด|ไมเกรน|ภูมิแพ้|หอบหืด|ริดสีดวง(?:ทวาร)?|ต้อกระจก|ต้อหิน|ซึมเศร้า|อัลไซเมอร์|พาร์กินสัน|สะเก็ดเงิน|ปวดข้อ|ปวดเข่า|ปวดหลัง|ปวดกระดูก|ไตวาย|ไตเสื่อม|ตับแข็ง|ตับอักเสบ";
  const DISEASE = "(?:โรค(?:" + CONDITION + "|ข้อ|กระดูก(?:และข้อ)?|หัวใจ|ไต|ตับ|ผิวหนัง|กระเพาะ(?:อาหาร)?|ปอด|เก๊าท์)?|" + CONDITION + ")";
  const EN_DISEASE = "(?:disease|diabetes|cancer|arthritis|joint|bone|hypertension|blood pressure|gout|kidney|liver|heart|stroke|asthma|migraine|pain)";

  const CLAIMS = [
    { type: "cureAll", th: "อ้างรักษาได้ทุกโรค", en: "Cures everything",
      th_re: /ครอบจักรวาล|(?:รักษา|หาย)(?:ได้)?(?:ทุก|สารพัด)โรค/, en_re: /\bcures? (?:everything|all diseases|every disease)\b/ },
    { type: "treat", th: "อ้างรักษาโรค", en: "Treats a disease",
      th_re: new RegExp("(?:รักษา|บำบัด|บรรเทา|แก้|ลดอาการ)(?:อาการ|ให้หาย)?[ก-๙]{0,6}?" + DISEASE + "|ลด(?:ระดับ)?(?:น้ำตาลในเลือด|ไขมันในเลือด|ความดัน)|" + DISEASE + "[ก-๙]{0,6}?หาย(?:ขาด)?|หายขาด"),
      en_re: new RegExp("\\b(?:cures?|cured|treats?|heals?|relieves?|reverses?)\\b[\\w\\s-]{0,25}?\\b" + EN_DISEASE) },
    { type: "prevent", th: "อ้างป้องกันโรค", en: "Prevents a disease",
      th_re: new RegExp("ป้องกัน(?:การเกิด)?" + DISEASE), en_re: new RegExp("\\bprevents?\\b[\\w\\s-]{0,20}?\\b" + EN_DISEASE) },
    { type: "weightFast", th: "อ้างลดน้ำหนัก", en: "Weight loss",
      th_re: /ลด(?:น้ำหนัก|ความอ้วน|พุง)|ผอม(?:ได้|ลง)?(?:ทันที|ใน\d+วัน)|ไม่ต้องออกกำลังกาย/, en_re: /\b(?:lose|losing) (?:\d+ ?kg|weight)|\bweight loss\b|\bslim(?:ming)? in\b/ },
    { type: "sexual", th: "อ้างเสริมสมรรถภาพทางเพศ", en: "Sexual performance",
      th_re: /สมรรถภาพทางเพศ|เสื่อมสมรรถภาพ|ปลุกอารมณ์|นกเขาไม่ขัน/, en_re: /\b(?:sexual performance|libido|erectile)\b/ },
    { type: "instant", th: "อ้างเห็นผลทันที", en: "Instant results",
      th_re: /เห็นผล(?:ทันที|ไว|เร็ว|ใน\d+(?:วัน|นาที|สัปดาห์))|(?:ขาว|ผอม|หาย)(?:ได้)?ทันที/, en_re: /\b(?:instant results|results in \d+ days?|works overnight)\b/ },
    { type: "safety", th: "อ้างปลอดภัย 100%", en: "Claims to be 100% safe",
      th_re: /ปลอดภัย100%?|100%?ปลอดภัย|ไม่มีผลข้างเคียง|(?:ได้รับ(?:การ)?)?รับรอง(?:ความ)?ปลอดภัยจากอย/, en_re: /\b(?:100% safe|no side effects|fda[- ]certified safe)\b/ },
    { type: "endorsement", th: "อ้างแพทย์แนะนำ", en: "Doctor endorsement",
      th_re: /(?:แพทย์|หมอ)(?:แนะนำ|รับรอง)/, en_re: /\bdoctors? (?:recommend|approved)/ },
    { type: "whitening", th: "อ้างทำให้ผิวขาว", en: "Skin whitening",
      th_re: /ขาว(?:ใส|จริง|ขึ้น|ไว|เร็ว|กระจ่าง|ออร่า)|ผิวขาว|ผิวกระจ่างใส/, en_re: /\bwhiten(?:s|ing)?\b/ }
  ];

  // Negation, questions and reports of a warning are not sales claims.
  const NEGATED_TH = /(?:ไม่|มิ)(?:ได้|สามารถ|ช่วย|มีผล|ควร)?(?:ใช้|ทำให้|ใน(?:การ)?)?(?:รักษา|บำบัด|บรรเทา|ป้องกัน|แก้|หาย|ลด|ขาว|ผอม)/;
  const NEGATED_EN = /\b(?:not|no|never|cannot|can't|doesn't|don't|won't|isn't)\b[\w\s-]{0,20}?\b(?:cure|treat|heal|prevent|relieve|whiten|lose)/;
  const QUESTION = /จริง(?:หรือ|ไหม|มั้ย)|หรือเปล่า|ไหม(?:คะ|ครับ|ค่ะ|นะ)?$|มั้ย|\?/;
  const REPORT = /อย\.?(?:ออก)?เตือน|เตือนภัย|ข่าวปลอม|เกินจริง|หลอกลวง|\b(?:warning|misleading|fake news|false advertising)\b/;

  const INGREDIENTS = [
    { id: "paracetamol", re: /paracetamol|พาราเซตามอ[ลน]/ },
    { id: "ibuprofen", re: /ibuprofen|ไอบูโพรเฟน/ },
    { id: "aspirin", re: /aspirin|แอสไพริน/ }
  ];
  const THAI_AMOUNTS = { "หนึ่งร้อย": 100, "สองร้อย": 200, "สามร้อย": 300, "สี่ร้อย": 400, "ห้าร้อย": 500, "หกร้อย": 600, "แปดร้อย": 800, "หนึ่งพัน": 1000, "พัน": 1000 };
  const STRENGTH = /(\d+(?:\.\d+)?|หนึ่งร้อย|สองร้อย|สามร้อย|สี่ร้อย|ห้าร้อย|หกร้อย|แปดร้อย|หนึ่งพัน|พัน)(?:mg|มก|มิลลิกรัม|มิลลิกราม|milligrams?)/;

  const FOOD_NUMBER = /(?<![\d-])(\d{2})[-\s](\d)[-\s](\d{5})[-\s](\d)[-\s](\d{4})(?![\d-])/;
  const PLAIN_13 = /(?<!\d)\d{13}(?!\d)/;
  const DRUG_NUMBER = /(?<![a-z0-9])(\d{1,2})\s*([a-z])\s*(\d{1,5})\s*\/\s*(\d{2})(?!\d)/i;
  const SUPPLEMENT_WORDS = /ผลิตภัณฑ์เสริมอาหาร|อาหารเสริม|\bdietary supplement|\bsupplement\b/;

  const aliasCache = new Map();
  const aliasRe = a => aliasCache.get(a) || aliasCache.set(a, new RegExp(a, "i")).get(a);

  function detectClaims(text) {
    const spaced = normalise(text);
    const compact = compactOf(spaced);
    const found = [];
    for (const claim of CLAIMS) {
      const m = compact.match(claim.th_re) || spaced.match(claim.en_re);
      if (m) found.push({ type: claim.type, th: claim.th, en: claim.en, text: m[0] });
    }
    // "Cures everything" already implies a treatment claim.
    if (found.some(c => c.type === "cureAll") && !found.some(c => c.type === "treat")) {
      const cure = found.find(c => c.type === "cureAll");
      found.push({ type: "treat", th: "อ้างรักษาโรค", en: "Treats a disease", text: cure.text });
    }
    let label = null;
    for (const ing of INGREDIENTS) {
      const at = compact.search(ing.re);
      if (at < 0) continue;
      const after = compact.slice(at, at + 40);
      const s = after.match(STRENGTH);
      if (s) {
        const mg = THAI_AMOUNTS[s[1]] || Number(s[1]);
        label = { ingredient: ing.id, strengthMg: mg, text: after.slice(0, after.indexOf(s[0]) + s[0].length) };
        break;
      }
    }
    const negation = compact.match(NEGATED_TH) || spaced.match(NEGATED_EN);
    const question = compact.match(QUESTION) || spaced.match(/\?/);
    const report = compact.match(REPORT) || spaced.match(REPORT);
    const reason = negation ? { kind: "negation", text: negation[0] }
      : question ? { kind: "question", text: question[0] }
      : report ? { kind: "report", text: report[0] } : null;
    // A label reading can be stated with "ไม่" elsewhere ("ไม่ต้องห่วง"), but a
    // negated or questioned treatment never counts as a claim.
    return { claims: reason ? [] : found, heard: found, label, reason };
  }

  function identify(productText, speechText) {
    const both = normalise(productText + " \n " + speechText);
    const digitsText = both;
    let number = null;
    const food = digitsText.match(FOOD_NUMBER);
    const drug = digitsText.match(DRUG_NUMBER);
    const plain = digitsText.match(PLAIN_13);
    if (drug) number = { kind: "drug", text: drug[0].trim(), key: (drug[1] + drug[2] + drug[3] + "/" + drug[4]).toUpperCase() };
    else if (food) number = { kind: "food", text: food[0].trim(), key: food.slice(1, 6).join("") };
    else if (plain) number = { kind: "plain13", text: plain[0], key: plain[0] };

    let record = null, by = null;
    if (number) {
      record = DATA.records.find(r => r.numbers.some(n => n.toUpperCase() === number.key));
      if (record) by = "number";
    }
    if (!record) {
      record = DATA.records.find(r => r.aliases.some(a => aliasRe(a).test(both)));
      if (record) by = "name";
    }
    let category = record ? record.category : null;
    let categoryFrom = record ? "record" : null;
    if (!category && number && number.kind === "drug") { category = "drug"; categoryFrom = "number"; }
    if (!category && number && number.kind === "food") { category = "food"; categoryFrom = "number"; }
    if (!category && SUPPLEMENT_WORDS.test(both)) { category = "supplement"; categoryFrom = "words"; }
    return { record, by, number, category, categoryFrom };
  }

  const CATEGORY = {
    supplement: ["ผลิตภัณฑ์เสริมอาหาร", "Food supplement"],
    food: ["อาหาร (เลขสารบบอาหาร)", "Food or supplement"],
    cosmetic: ["เครื่องสำอาง", "Cosmetic"],
    drug: ["ยา", "Medicine"]
  };

  // Compare only the fields copied from one label. A lot mentioned in a sales
  // pitch, a partial brand, or the name of a second product cannot identify a pack.
  function noticeLabel(label, lot, notices) {
    const clean = value => normalise(value).trim().replace(/\s+/g, " ");
    const nameKey = value => clean(value).replace(/\s+/g, "");
    let product = clean(label);
    let printedLot = clean(lot);
    const inline = product.match(/^(.*?)\s*(?:\b(?:lot|batch)(?:\s*(?:no\.?|number))?|รุ่น(?:การ|ที่)?ผลิต|เลขที่ผลิต)\s*[.:#-]?\s*([a-z0-9][a-z0-9./-]*)$/i);
    if (inline) {
      product = inline[1].replace(/[·,;\s]+$/, "");
      if (printedLot && printedLot !== inline[2]) return { product, conflict: true };
      printedLot = inline[2];
    }
    for (const notice of notices) {
      for (const name of [notice.name, ...notice.aliases]) {
        for (const listedLot of notice.lots) {
          const value = clean(listedLot);
          // Accept a bare lot at the end of an otherwise exact label, too.
          const bare = product.endsWith(" " + value) && nameKey(product.slice(0, -value.length - 1)) === nameKey(name);
          if (bare && printedLot && printedLot !== value) return { product: name, conflict: true };
          if (bare || (nameKey(product) === nameKey(name) && printedLot === value)) {
            return { product: name, lot: listedLot, notice };
          }
        }
      }
    }
    const related = notices.find(n => [n.name, ...n.aliases].some(name => nameKey(name) === nameKey(product)));
    return { product, lot: printedLot, related };
  }

  function noticeSource(notice) {
    return { title: "Thai FDA counterfeit medicine notice", titleTh: "ประกาศยาปลอมจาก อย.", date: notice.date, url: notice.url };
  }

  function check(input, notices = []) {
    const said = String(input.said || "");
    const labelText = String(input.label || "");
    // Detect each field separately so label text never joins a spoken phrase.
    const fromSaid = detectClaims(said), fromLabel = detectClaims(labelText);
    const merge = (a, b) => a.concat(b.filter(c => !a.some(x => x.type === c.type)));
    const speech = { claims: merge(fromSaid.claims, fromLabel.claims), heard: merge(fromSaid.heard, fromLabel.heard),
      label: fromSaid.label || fromLabel.label, reason: fromSaid.reason };
    const id = identify(labelText, said);
    const claims = speech.claims;
    const claimTypes = new Set(claims.map(c => c.type));
    const r = id.record;
    const out = {
      state: "quiet", titleTh: "ยังไม่มีคำอ้างให้ตรวจ", titleEn: "No checkable claim",
      detailTh: "ยังไม่พบคำอ้างด้านสุขภาพหรือข้อมูลบนฉลากที่ตรวจได้ ราคาหรือคำทักทายจะไม่ทำให้เกิดคำเตือน",
      detailEn: "No health claim or label detail to check. Prices and greetings never trigger a verdict.",
      source: null, alsoSource: null, claims, heard: speech.heard, reason: speech.reason,
      label: speech.label, identity: id, rule: null, matched: []
    };
    const set = fields => Object.assign(out, fields);

    const printed = noticeLabel(labelText, input.lot, notices);
    if (printed.notice) {
      const { notice, lot } = printed;
      return set({ state: "warning", notice, lot, matched: ["product", "lot"],
        titleTh: "ชื่อและรุ่นผลิตตรงกับประกาศยาปลอม", titleEn: "Product and lot listed in a counterfeit notice",
        detailTh: "อย. เผยแพร่ประกาศเกี่ยวกับ " + notice.name + " รุ่นการผลิต " + lot + " ตรวจเทียบฉลากกับรายละเอียดในประกาศ",
        detailEn: "The Thai FDA notice lists " + notice.name + ", lot " + lot + ". Open the notice to compare the packaging and other identifying details.",
        source: noticeSource(notice) });
    }
    if (printed.conflict || printed.related || (printed.lot && r?.kind !== "alert")) {
      return set({ state: "unknown", relatedNotice: printed.related, source: printed.related ? noticeSource(printed.related) : null,
        titleTh: "ยังยืนยันรุ่นการผลิตไม่ได้", titleEn: "Product and lot unverified",
        detailTh: "ตรวจชื่อยา ความแรง และรุ่นการผลิตบนฉลากเดียวกัน",
        detailEn: printed.conflict ? "The entered lot numbers differ. Check the lot on the pack." :
          printed.related ? "There is a notice for this medicine. Compare the strength, lot and packaging details in the original publication." :
          "Check the product name, strength and lot against the original publication. A missing record cannot establish authenticity." });
    }

    if (!said.trim() && !labelText.trim()) {
      return set({ state: "idle", titleTh: "พร้อมตรวจ", titleEn: "Ready to check",
        detailTh: "พิมพ์หรือพูดสิ่งที่ผู้ขายบอก แล้วใส่ชื่อหรือเลขบนฉลาก", detailEn: "Type or say what the seller said, then add the name or number on the label." });
    }

    // 1. A registration record checks the label details the seller stated.
    if (r && r.kind === "registration" && speech.label) {
      const numberShown = id.number && r.numbers.includes(id.number.key);
      const sameIngredient = speech.label.ingredient === r.ingredient;
      const sameStrength = speech.label.strengthMg === r.strengthMg;
      if (!numberShown) {
        return set({ state: "unknown", titleTh: "ขอเลขทะเบียนบนฉลาก", titleEn: "Registration number needed",
          detailTh: "ชื่อ " + r.nameTh + " ตรงกับทะเบียนที่ตรวจไว้ แต่ต้องเห็นเลขทะเบียนบนฉลากก่อนจึงยืนยันตัวยาและความแรงได้",
          detailEn: "The name matches a reviewed record, but the registration number on the label is needed before the ingredient and strength can be confirmed.",
          source: r.source });
      }
      if (sameIngredient && sameStrength) {
        return set({ state: "match", titleTh: r.ingredientTh + " " + r.strengthMg + " มก. ตรงทะเบียน",
          titleEn: r.ingredient[0].toUpperCase() + r.ingredient.slice(1) + " " + r.strengthMg + " mg matches the record",
          detailTh: "ทะเบียนยา " + r.numbers[0].replace(/^(\d+[A-Z])/, "$1 ") + " ระบุ" + r.ingredientTh + " " + r.strengthMg + " มิลลิกรัมต่อเม็ด ยืนยันเฉพาะตัวยาและความแรงที่ผู้ขายกล่าวถึง ไม่ได้ยืนยันสรรพคุณอื่น",
          detailEn: "The record lists " + r.ingredient + " " + r.strengthMg + " mg per tablet. This confirms the stated ingredient and strength only, not any other promise.",
          source: r.source, matched: ["ingredient", "strength", "registration"] });
      }
      return set({ state: "mismatch", titleTh: "ไม่ตรงกับทะเบียนยา", titleEn: "Does not match the record",
        detailTh: "ผู้ขายพูดว่า " + speech.label.text + " แต่ทะเบียนระบุ" + r.ingredientTh + " " + r.strengthMg + " มิลลิกรัม",
        detailEn: "The seller stated " + speech.label.strengthMg + " mg " + speech.label.ingredient + ", but the record lists " + r.strengthMg + " mg " + r.ingredient + ".",
        source: r.source, matched: sameIngredient ? ["ingredient"] : [] });
    }

    // 2. An official alert about the identified product.
    if (r && r.kind === "alert") {
      const covered = claims.some(c => r.claims.includes(c.type));
      return set(covered
        ? { state: "warning", titleTh: "มีคำเตือนจาก อย.", titleEn: "Official warning",
            detailTh: r.claimMatchTh, detailEn: r.claimMatchEn, source: r.source }
        : { state: "warning", titleTh: "อย. เคยเตือนเรื่องสินค้านี้", titleEn: "Official alert about this product",
            detailTh: r.summaryTh, detailEn: r.summaryEn, source: r.source });
    }

    // 3. A category rule covers products that have no record of their own.
    const rule = DATA.rules.find(x => x.categories.includes(id.category) && claims.some(c => x.claims.includes(c.type)));
    if (rule) {
      return set({ state: "concern", titleTh: rule.titleTh, titleEn: rule.titleEn,
        detailTh: rule.detailTh, detailEn: rule.detailEn, source: rule.source, alsoSource: rule.alsoSource, rule });
    }

    // 4. A claim that cannot be tied to evidence.
    if (claims.length || (speech.label && !r)) {
      if (!id.category && !r) {
        return set({ state: "unknown", titleTh: "ยังยืนยันไม่ได้", titleEn: "Unable to verify",
          detailTh: "ได้ยินคำอ้าง แต่ยังระบุสินค้าไม่ได้ ขอดูชื่อและเลข อย. บนฉลากก่อนตัดสินใจ",
          detailEn: "A claim was heard, but the product is not identified. Ask to see the name and FDA number on the label before deciding." });
      }
      return set({ state: "unknown", titleTh: "ยังยืนยันไม่ได้", titleEn: "Unable to verify",
        detailTh: "ระบุสินค้าได้ แต่บันทึกที่ตรวจแล้วยังไม่ครอบคลุมคำอ้างนี้ ตรวจเลข อย. ที่เว็บไซต์ อย. ก่อนซื้อ",
        detailEn: "The product is identified, but the reviewed records do not cover this claim. Check the FDA number on the FDA website before buying." });
    }

    if (!said.trim() && labelText.trim() && !r && !speech.reason) {
      return set({ state: "unknown", titleTh: "ยังยืนยันฉลากนี้ไม่ได้", titleEn: "Label unverified",
        detailTh: "ยังไม่พบข้อมูลที่ยืนยันสินค้าตามฉลากนี้",
        detailEn: "The reviewed records do not establish a finding for this label." });
    }
    if (speech.reason) {
      const why = { negation: ["ประโยคนี้เป็นการปฏิเสธ จึงไม่นับเป็นคำอ้าง", "The sentence is negated, so it is not a claim."],
        question: ["ประโยคนี้เป็นคำถาม จึงไม่นับเป็นคำอ้าง", "The sentence is a question, so it is not a claim."],
        report: ["ประโยคนี้เล่าถึงคำเตือน ไม่ใช่คำโฆษณา", "The sentence reports a warning rather than making a sales claim."] }[speech.reason.kind];
      return set({ detailTh: why[0], detailEn: why[1] });
    }
    return out;
  }

  const api = { check, detectClaims, identify, normalise, noticeLabel, CATEGORY, CLAIMS };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.CBB_ENGINE = api;
})(typeof window !== "undefined" ? window : globalThis);
