const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const extension = path.join(__dirname, "../extension");

test("the registered shortcuts target the monitored document and release its capture", async () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(extension, "manifest.json"), "utf8"));
  const commands = manifest.commands;
  assert.equal(commands["focus-sign"].suggested_key.default, "Alt+Shift+K");
  assert.equal(commands["stop-monitoring"].suggested_key.default, "Alt+Shift+X");
  let onCommand;
  let session = { active: true, tabId: 41, documentId: "document-1" };
  let closed = false;
  const calls = [];
  const event = { addListener() {} };
  const chrome = {
    commands: { onCommand: { addListener(fn) { onCommand = fn; } } },
    runtime: { getURL: file => "chrome-extension://test/" + file, getContexts: async () => [{}],
      sendMessage: async () => {}, onMessage: event },
    storage: { session: { get: async () => ({ capture: session }), set: async data => { session = data.capture; } } },
    tabs: { onUpdated: event, onRemoved: event,
      update: async (id, options) => { calls.push(["activate", id, options.active]); return { windowId: 8 }; },
      sendMessage: async (id, message, to) => { calls.push([message.type, id, to?.documentId]); } },
    windows: { update: async (id, options) => { calls.push(["window", id, options.focused]); } },
    offscreen: { closeDocument: async () => { closed = true; } }, action: { setBadgeText: async () => {} }
  };
  const context = vm.createContext({ chrome });
  vm.runInContext(fs.readFileSync(path.join(extension, "background.js"), "utf8"), context);
  async function invoke(command) {
    onCommand(command);
    await vm.runInContext("commands", context);
  }
  await invoke("focus-sign");
  assert.deepEqual(calls, [["activate", 41, true], ["window", 8, true], ["FOCUS_SIGN", 41, "document-1"]]);
  await invoke("stop-monitoring");
  assert.equal(closed, true);
  assert.equal(session.active, false);
  const count = calls.length;
  await invoke("focus-sign");
  assert.equal(calls.length, count);
});

test("Thai sources use local names and dates, and spoken units are expanded", () => {
  const context = vm.createContext({ URL });
  vm.runInContext(fs.readFileSync(path.join(extension, "copy.js"), "utf8"), context);
  const { sourceLabel, speechText } = context.checkBeforeBuyingCopy;
  assert.match(sourceLabel({ title: "FDA", titleTh: "อย.", date: "2025-06-30" }), /อย\..*30 มิถุนายน 2568/);
  assert.equal(speechText("พาราเซตามอล 500 มก. ต่อเม็ด"), "พาราเซตามอล ห้าร้อยมิลลิกรัม ต่อเม็ด");
});

test("buying advice follows the evidence and stays cautious for an unverified sale", () => {
  const context = vm.createContext({ URL });
  vm.runInContext(fs.readFileSync(path.join(extension, "copy.js"), "utf8"), context);
  const { buyingAdvice } = context.checkBeforeBuyingCopy;

  const lot = buyingAdvice({ state: "warning", alertLot: "L2511035" });
  assert.match(lot.th, /อย่าซื้อ.*L2511035/);
  assert.match(lot.en, /Do not buy lot L2511035/);
  const printed = buyingAdvice({ state: "warning", scope: "printed-claim" });
  assert.match(printed.en, /Do not buy for this advertised benefit/);
  assert.equal(buyingAdvice({ state: "warning", scope: "spoken-claim" }).th, printed.th);
  const legacy = { state: "warning", source: { url: "https://www.antifakenewscenter.com/ผลิตภัณฑ์สุขภาพ/planty-life/" } };
  assert.equal(buyingAdvice(legacy).th, printed.th);
  assert.match(buyingAdvice({ state: "warning", sources: [] }).en, /Read the warning/);

  const label = buyingAdvice({ state: "match", scope: "printed-label" });
  assert.match(label.en, /claimed benefit/);
  assert.match(label.detailEn, /pack and the promised benefit are still unverified/);
  for (const state of ["unknown", "mismatch", "concern"]) {
    assert.match(buyingAdvice({ state }).en, /Wait before buying/);
  }
  for (const finding of [null, { state: "quiet" }]) {
    assert.match(buyingAdvice(finding).th, /ถ้าจะซื้อ/);
    assert.match(buyingAdvice(finding).detailEn, /No health claim has been verified/);
  }
});

test("the toolbar keeps buying advice on its monitored tab and leaves Stop available elsewhere", async () => {
  const nodes = new Map();
  function element(id) {
    if (!nodes.has(id)) nodes.set(id, { dataset: {}, addEventListener() {}, removeAttribute() {} });
    return nodes.get(id);
  }
  const capture = { active: true, status: "monitoring", tabId: 11, tabTitle: "Medicine seller",
    finding: { state: "warning", alertLot: "A665200", detailTh: "รุ่นที่อยู่ในประกาศเตือน" } };
  let receive;
  const chrome = {
    runtime: { onMessage: { addListener(handler) { receive = handler; } }, sendMessage: async () => capture },
    commands: { getAll: async () => [] },
    tabs: { query: async () => [{ id: 22, title: "A different seller", url: "https://example.com/other" }] }
  };
  const context = vm.createContext({ URL, chrome, document: { getElementById: element } });
  for (const file of ["copy.js", "popup.js"]) vm.runInContext(fs.readFileSync(path.join(extension, file), "utf8"), context);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(element("latest").hidden, true);
  assert.equal(element("source").hidden, true);
  assert.match(element("tabName").textContent, /Medicine seller/);
  assert.equal(element("actionEnglish").textContent, "Stop checking");
  assert.equal(element("action").disabled, false);

  receive({ type: "STATE_CHANGED", state: { ...capture, tabId: 22, tabTitle: "A different seller" } });
  assert.equal(element("latest").hidden, false);
  assert.match(element("findingEnglish").textContent, /Do not buy lot A665200/);
  receive({ type: "STATE_CHANGED", state: { ...capture, tabId: 22, finding: null } });
  assert.match(element("findingEnglish").textContent, /Wait for evidence/);
});
