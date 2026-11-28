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
