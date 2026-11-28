const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const vm = require("node:vm");

const script = readFileSync(join(__dirname, "../dist/notice-search.js"), "utf8");
const source = "https://safetyalert.fda.moph.go.th";
const title = "แจ้งเตือนเฝ้าระวังผลิตภัณฑ์ยาปลอม SIDEGRA 100 mg รุ่นการผลิต A665200";
const date = "02 ก.ค. 69";
const path = "/notification/sidegra-a665200/";

// Model the table and count returned by the public FDA search form.
function row(name, category, href) {
  return { cells: ["1", name, "ประกาศแจ้งเตือน", category, date].map(textContent => ({ textContent })).concat({
    querySelector: selector => selector === "a[href]" && href ? { getAttribute: () => href } : null
  }) };
}

function page(total, rows) {
  const cells = ["ลำดับ", "ชื่อเรื่อง", "กลุ่มเนื้อหา", "หมวดหมู่", "วันที่เผยแพร่", ""].map(textContent => ({ textContent }));
  const table = { tHead: { rows: [{ cells }] }, tBodies: [{ rows }] };
  const parts = { "h3 span": { textContent: "ผลลัพธ์การค้นหา " + total + " รายการ" }, table };
  return { querySelector: selector => parts[selector] };
}

function browser(result, fetch = async () => ({ ok: true, text: async () => "FDA page" })) {
  const document = { createElement(tag) {
    assert.equal(tag, "template");
    return { content: { querySelector: selector => selector === ".search-content" ? result : null } };
  } };
  const window = {};
  vm.runInNewContext(script, { window, document, URL, fetch });
  return window.NoticeSearch;
}

test("the FDA search sends an encoded, cancellable query and returns dated official medicine notices", async () => {
  const signal = new AbortController().signal;
  const result = page(62, [
    row(title, "ยา", path), row("โฆษณาเกินจริง SIDEGRA", "ยา", "/anti-fakenews/item/"),
    row(title, "อาหาร", path), row(title, "ยา", "https://example.org/notification/spoof/"),
    row("แจ้งเตือนเฝ้าระวังผลิตภัณฑ์ยาปลอม BRAVECTO", "ยา", "/notification/bravecto/"),
    row("แจ้งเตือนยาปลอมสำหรับสัตว์", "ยา", "/notification/another-veterinary-product/")
  ]);
  const search = browser(result, async (url, options) => {
    const requested = new URL(url);
    assert.equal(requested.origin, source);
    assert.equal(requested.searchParams.get("s"), "ยา & SIDEGRA");
    assert.equal(options.signal, signal);
    assert.equal(options.credentials, "omit");
    return { ok: true, text: async () => "FDA page" };
  });
  const reply = await search.search(" ยา & SIDEGRA ", { signal });
  assert.deepEqual(structuredClone(reply), {
    total: 62, examined: 6, notices: [{ title, date, url: source + path }], url: search.searchUrl("ยา & SIDEGRA")
  });
});

test("a reported empty search is distinct from results filtered out of the counterfeit-medicine list", async () => {
  const none = await browser(page(0, [])).search("absent medicine");
  const filtered = await browser(page(1, [row("ข่าวยา", "ยา", path)])).search("other medicine");
  assert.equal(none.total, 0);
  assert.equal(none.notices.length, 0);
  assert.equal(filtered.total, 1);
  assert.equal(filtered.notices.length, 0);
});

test("unreadable or unsuccessful official responses never become an empty search", async () => {
  for (const result of [null, page("?", []), page(1, []), page(1, [{ cells: [] }])]) {
    await assert.rejects(browser(result).search("medicine"), /could not be read/);
  }
  await assert.rejects(browser(null, async () => ({ ok: false, status: 503 })).search("medicine"), /HTTP 503/);
  const failure = new DOMException("Aborted", "AbortError");
  await assert.rejects(browser(null, async () => { throw failure; }).search("medicine"), { name: "AbortError" });
});
