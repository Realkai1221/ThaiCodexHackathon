const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const extension = path.join(__dirname, "../extension");
const popupUrl = "chrome-extension://test/popup.html";

function run(file, globals) {
  vm.runInNewContext(fs.readFileSync(path.join(extension, file), "utf8"), globals);
}

function loadExtension(fetch) {
  let onMessage;
  const runtime = {
    id: "test",
    getURL: file => `chrome-extension://test/${file}`,
    onMessage: { addListener: listener => { onMessage = listener; } }
  };
  const event = { addListener() {} };
  const chrome = {
    runtime,
    tabs: { onUpdated: event, onRemoved: event, query: async () => [] },
    storage: { session: { get: async () => ({}) } }
  };
  run("background.js", { chrome, fetch, AbortSignal });
  const send = (message, url = popupUrl) => new Promise(resolve => {
    if (!onMessage(message, { id: "test", url }, resolve)) resolve(undefined);
  });

  const elements = new Map();
  const node = tag => ({
    tag, children: [], dataset: {}, value: "", textContent: "",
    append(...nodes) { this.children.push(...nodes); },
    replaceChildren() { this.children = []; },
    addEventListener(name, listener) { this[name] = listener; },
    focus() { this.focused = true; },
    removeAttribute() {}
  });
  const element = id => {
    if (!elements.has(id)) elements.set(id, node(id));
    return elements.get(id);
  };
  const inputs = { transcript: "", text: "", label_text: "" };
  run("popup.js", {
    document: { getElementById: element, createElement: node },
    chrome: { ...chrome, runtime: { sendMessage: send, onMessage: event } },
    URL,
    FormData: class { [Symbol.iterator]() { return Object.entries(inputs)[Symbol.iterator](); } }
  });
  return { send, element, inputs, submit: () => element("textForm").submit({ preventDefault() {} }) };
}

function descendants(node) {
  return [node, ...node.children.flatMap(descendants)];
}

test("the popup submits text through the service worker and renders the dated official source", async () => {
  const claim = {
    status: "warning", product: "Planty Life", claim: "ครีมตัวนี้รักษาโรคข้อได้",
    explanation_th: "คำเตือน", explanation_en: "Official finding",
    source_url: "https://www.antifakenewscenter.com/planty-life/", source_date: "2026-11-24",
    regulatory_comparisons: [
      { authority: "U.S. FDA", source_url: "https://www.fda.gov/example" },
      { authority: "Untrusted", source_url: "https://www.fda.gov.example.test/" }
    ]
  };
  let request;
  const extension = loadExtension(async (url, options) => {
    request = { url, options };
    return { ok: true, json: async () => ({ ...claim, claims: [claim] }) };
  });
  Object.assign(extension.inputs, { transcript: claim.claim, label_text: claim.product });
  await extension.submit();

  assert.equal(request.url, "http://127.0.0.1:8765/analyze/text");
  assert.equal(request.options.method, "POST");
  assert.equal(request.options.headers["Content-Type"], "application/json");
  assert.deepEqual(JSON.parse(request.options.body), extension.inputs);
  const result = extension.element("textResult");
  assert.equal(result.dataset.result, "warning");
  assert.equal(result.hidden, false);
  const links = descendants(result).filter(node => node.tag === "a");
  assert.deepEqual(links.map(link => link.href), [claim.source_url, "https://www.fda.gov/example"]);
  assert.match(links[0].textContent, /2026-11-24/);
  assert.equal(extension.element("textInputs").disabled, false);
});

test("page scripts cannot trigger text analysis and a failed retry clears the previous result", async () => {
  let requests = 0;
  const extension = loadExtension(async () => ++requests === 1
    ? { ok: true, json: async () => ({ status: "no_claim", claims: [] }) }
    : { ok: false, status: 503, json: async () => ({ detail: "Claim extraction is unavailable." }) });
  assert.equal(await extension.send({ type: "ANALYZE_TEXT", payload: {} }, "https://stream.example/"), undefined);
  await extension.submit();
  assert.equal(requests, 0);
  extension.inputs.text = "100 บาท";
  await extension.submit();
  assert.equal(extension.element("textResult").dataset.result, "no_claim");
  await extension.submit();
  assert.equal(requests, 2);
  assert.equal(extension.element("textResult").hidden, true);
  assert.match(extension.element("textError").textContent, /Claim extraction is unavailable/);
});
