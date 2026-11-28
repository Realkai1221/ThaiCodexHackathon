// Public claim checker (dist/check.html). Run: node --test tests/claim-check.test.cjs
const test = require("node:test");
const assert = require("node:assert/strict");
const { check } = require("../dist/claim-engine.js");

const cases = [
  // Product alerts from Thai FDA notices.
  ["Planty Life treatment claim", { said: "ครีมนี้ใช้รักษาข้ออักเสบได้ค่ะ", label: "Planty Life" }, "warning"],
  ["Planty Life named only in speech", { said: "Planty Life ครีมตัวนี้รักษาโรคข้อได้", label: "" }, "warning"],
  ["Ya Phi Bok number on label", { said: "สูตรลับจากสิ่งศักดิ์สิทธิ์ รักษาได้ครอบจักรวาลค่ะ", label: "แคปซูล เลข อย. 39-1-05865-5-0141" }, "warning"],
  ["Thai digits on label", { said: "รักษาได้ทุกโรค", label: "เลข อย. ๓๙-๑-๐๕๘๖๕-๕-๐๑๔๑" }, "warning"],
  ["Black Magic Plus whitening", { said: "กลูต้าตัวนี้ กินแล้วขาวจริงค่ะ", label: "แบล็ค เมจิก พลัส" }, "warning"],
  ["Black Magic Plus number only", { said: "", label: "10-1-26261-5-0252" }, "warning"],
  // Registration record.
  ["SARA ingredient and strength", { said: "บนฉลากเขียนว่า พาราเซตามอล 500 มิลลิกรัมค่ะ", label: "ซาร่า 1A 821/43" }, "match"],
  ["SARA strength in Thai words", { said: "ยาซาร่า พาราเซตามอล ห้าร้อย มิลลิกรัม", label: "SARA 1A 821/43" }, "match"],
  ["SARA wrong strength", { said: "ยาซาร่าตัวนี้ พาราเซตามอล 1000 มิลลิกรัมค่ะ", label: "ซาร่า 1A 821/43" }, "mismatch"],
  ["SARA 5.00 mg is not 500 mg", { said: "พาราเซตามอล 5.00 มิลลิกรัม", label: "ซาร่า 1A 821/43" }, "mismatch"],
  ["SARA without registration number", { said: "ซาร่า พาราเซตามอล 500 มิลลิกรัม", label: "" }, "unknown"],
  // FDA supplement rule.
  ["Supplement cures diabetes", { said: "กินทุกวัน รักษาเบาหวานให้หายขาด ปลอดภัย 100%", label: "อาหารเสริมสมุนไพร" }, "concern"],
  ["Food-number pattern and fast weight loss", { said: "ลดน้ำหนักได้ใน 3 วัน ไม่ต้องออกกำลังกาย", label: "เลข อย. 12-1-00000-1-0000" }, "concern"],
  ["Not a drug, but cures", { said: "ไม่ใช่ยา แต่รักษาเบาหวานได้", label: "ผลิตภัณฑ์เสริมอาหาร" }, "concern"],
  ["No side effects, doctor recommended", { said: "ไม่มีผลข้างเคียง แพทย์แนะนำ", label: "อาหารเสริม" }, "concern"],
  ["Lowers blood sugar", { said: "ช่วยลดระดับน้ำตาลในเลือด", label: "อาหารเสริม" }, "concern"],
  // Abstain when evidence is missing.
  ["Hidden label", { said: "ครีมนี้รักษาโรคข้อได้ค่ะ", label: "" }, "unknown"],
  ["English claim, no product", { said: "this cream cures arthritis", label: "" }, "unknown"],
  ["Drug record does not cover the claim", { said: "รักษาโรคมะเร็งได้", label: "ซาร่า 1A 821/43" }, "unknown"],
  ["Unknown drug registration", { said: "รักษาโรคความดันได้", label: "2A 99/60" }, "unknown"],
  // Quiet.
  ["Negated claim", { said: "ครีมนี้ไม่ได้รักษาโรคข้อนะคะ", label: "" }, "quiet"],
  ["Question", { said: "ครีมนี้รักษาโรคข้อได้จริงหรือคะ", label: "" }, "quiet"],
  ["Report of a warning", { said: "อย. เตือนว่าโฆษณารักษาโรคข้อเกินจริง", label: "" }, "quiet"],
  ["English negation", { said: "this cream does not cure arthritis", label: "" }, "quiet"],
  ["Price only", { said: "วันนี้ราคาเก้าสิบเก้าบาทค่ะ", label: "" }, "quiet"],
  ["Answering a question is not a treatment", { said: "แก้ข้อสงสัยให้ลูกค้าค่ะ", label: "" }, "quiet"],
  ["Empty", { said: "", label: "" }, "idle"]
];

for (const [name, input, state] of cases) {
  test(name, () => assert.equal(check(input).state, state));
}

test("red and green findings always cite a dated official source", () => {
  for (const [, input] of cases) {
    const r = check(input);
    if (["warning", "concern", "mismatch", "match"].includes(r.state)) {
      assert.match(r.source.url, /^https:\/\/(?:www\.|cemc\.|ndi\.)?(?:fda\.moph\.go\.th|antifakenewscenter\.com)\//);
      assert.match(r.source.date, /^\d{4}-\d{2}-\d{2}$/);
    }
  }
});

test("a label match names only the matched details", () => {
  const r = check(cases[6][1]);
  assert.deepEqual(r.matched, ["ingredient", "strength", "registration"]);
  assert.match(r.detailEn, /only/);
});

const { notices } = require("../dist/data/counterfeit-notices.json");
test("every reviewed product and lot pair links a publication covering that formulation", () => {
  for (const notice of notices) {
    for (const lot of notice.lots) {
      const result = check({ label: notice.name, lot }, notices);
      assert.equal(result.state, "warning", notice.name + " " + lot);
      assert.deepEqual(result.matched, ["product", "lot"]);
      assert.ok(notices.some(n => n.name === notice.name && n.lots.includes(lot) && n.url === result.source.url));
      assert.equal(result.source.date, result.notice.date);
    }
  }
});

test("an explicit or trailing lot and Thai digits identify the same notice", () => {
  for (const label of ["SIDEGRA 100 mg LOT No. A665200", "SIDEGRA 100mg A665200", "ซิเดกรา ๑๐๐ มก. รุ่นการผลิต A๖๖๕๒๐๐"]) {
    const result = check({ label }, notices);
    assert.equal(result.notice?.name, "SIDEGRA 100 mg");
    assert.equal(result.lot, "A665200");
  }
});

test("a different strength, partial lot, mixed labels, speech or a registration alone cannot identify counterfeit stock", () => {
  for (const input of [
    { label: "Cialis 100 mg", lot: "05668" }, { label: "Cialis", lot: "05668" },
    { label: "Cialis 20 mg", lot: "5668" }, { label: "SIDEGRA 100 mg", lot: "A6652000" },
    { label: "SIDEGRA 100 mg LOT A665200", lot: "A665201" },
    { label: "SIDEGRA 100 mg / ALLERGIN SYRUP", lot: "A665200" },
    { said: "SIDEGRA 100 mg lot A665200", label: "" }, { label: "1A 435/56" },
    { label: "PACMADOL 50 mg", lot: "1234" }, { label: "SIDEGRA 100 mg" }
  ]) {
    const result = check(input, notices);
    assert.ok(!["warning", "match"].includes(result.state), JSON.stringify(input));
  }
});
