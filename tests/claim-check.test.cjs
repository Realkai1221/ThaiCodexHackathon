// Public claim checker (dist/check.html). Run: node --test tests/claim-check.test.cjs
const test = require("node:test");
const assert = require("node:assert/strict");
const { check, identify, fdaDrugLink } = require("../dist/claim-engine.js");
const { records } = require("../dist/data/records.js");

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

test("SARA registration formats produce its exact reviewed FDA URL", () => {
  const expected = records.find(record => record.id === "sara-500").source.url;
  for (const label of ["1A 821/43", "1a821/43", "1A 821 / 43", "1A 00821/43", "๑a ๘๒๑/๔๓"]) {
    const number = identify(label, "").number;
    assert.equal(number.canonical, "1A 821/43");
    assert.equal(fdaDrugLink(number), expected);
    assert.equal(fdaDrugLink(label), expected);
  }
});

test("short serials are padded only in rcno and base64 padding is URL-encoded", () => {
  const number = check({ label: "Private label · Reg. 2a 5/60", said: "Private seller comment" }).identity.number;
  assert.equal(number.canonical, "2A 5/60");
  assert.equal(fdaDrugLink(number), "https://ndi.fda.moph.go.th/drug_detail/index/?rcno=6000005&rctype=2A&register=MkEgNS82MA%3D%3D");
  assert.equal(identify("2A 00000/60", "").number.canonical, "2A 0/60");
});

test("a drug registration from either field remains available across verdicts", () => {
  for (const [input, state, canonical] of [
    [{ said: "Reg. 2a 5/60" }, "quiet", "2A 5/60"],
    [{ said: "treats arthritis", label: "2A 99 / 60" }, "unknown", "2A 99/60"],
    [{ said: "พาราเซตามอล 500 มิลลิกรัม", label: "ซาร่า 1A 821/43" }, "match", "1A 821/43"],
    [{ said: "Reg. 2A 5/60", label: "Planty Life" }, "warning", "2A 5/60"],
    [{ said: "พาราเซตามอล 500 มิลลิกรัม", label: "12-3-45678-9-0123" }, "unknown", null],
    [{ said: "treats arthritis" }, "unknown", null]
  ]) {
    const result = check(input);
    assert.equal(result.state, state);
    assert.equal(result.identity.number?.canonical ?? null, canonical);
    assert.equal(fdaDrugLink(result.identity.number), fdaDrugLink(canonical));
  }
});

test("lookup normalization preserves the original verdict for a zero-padded serial", () => {
  const result = check({ said: "พาราเซตามอล 500 มิลลิกรัม", label: "1A 00821/43" });
  assert.equal(result.identity.number.key, "1A00821/43");
  assert.equal(result.identity.by, null);
  assert.equal(result.state, "unknown");
  assert.equal(result.identity.number.canonical, "1A 821/43");
  assert.equal(fdaDrugLink(result.identity.number), records.find(r => r.id === "sara-500").source.url);
});

test("missing, non-drug and malformed registrations produce no FDA drug link", () => {
  for (const number of [null, undefined, identify("12-3-45678-9-0123", "").number,
    identify("1234567890123", "").number, "12-3-45678-9-0123", "1A 821/430",
    "text preceding 1A 821/43", { kind: "drug", key: "2A5/60&extra=private" }]) {
    assert.equal(fdaDrugLink(number), null);
  }
});
