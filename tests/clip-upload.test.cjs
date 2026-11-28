const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const page = fs.readFileSync(path.join(__dirname, "../web/upload/index.html"), "utf8");
const script = page.match(/<script>([\s\S]+)<\/script>/)[1];

function loadUpload(fetch) {
  const elements = new Map();
  const node = tag => ({
    tag, children: [], dataset: {}, listeners: {}, hidden: false, duration: 20,
    append(...nodes) { this.children.push(...nodes); },
    replaceChildren() { this.children = []; },
    addEventListener(event, callback) { this.listeners[event] = callback; },
    fire(event, payload) { return this.listeners[event](payload); },
    focus() {}, setAttribute() {}, removeAttribute() {}, load() {}, scrollIntoView() {},
    pause() { this.paused = true; }, async play() { this.paused = false; }
  });
  const element = id => {
    if (!elements.has(id)) elements.set(id, node(id));
    return elements.get(id);
  };
  const urls = [];
  class ObjectURL extends URL {
    static createObjectURL(file) { return "blob:" + file.name; }
    static revokeObjectURL(url) { urls.push(url); }
  }
  vm.runInNewContext(script, {
    document: { getElementById: element, createElement: node }, window: node("window"),
    fetch, URL: ObjectURL, AbortController, FormData: class extends Map { append(key, value) { this.set(key, value); } }
  });
  function select(name) {
    const file = { name, type: "video/mp4", size: 100 };
    element("video-file").files = [file];
    element("video-file").fire("change");
    element("preview").fire("loadedmetadata");
    return file;
  }
  const submit = () => element("upload-form").fire("submit", { preventDefault() {} });
  return { element, select, submit, urls };
}

test("upload previews the file, posts it as video, and replays a finding's time range", async () => {
  let request;
  const app = loadUpload(async (url, options) => {
    request = { url, ...options };
    return { ok: true, json: async () => ({ checkedWindows: 4, totalWindows: 4, findings: [{
      startMs: 4000, endMs: 10500, state: "warning", titleEn: "Official warning",
      source: { title: "Thai FDA", date: "2026-11-24", url: "https://www.fda.moph.go.th/" }
    }] }) };
  });
  const file = app.select("clip.mp4");
  const video = app.element("preview");
  assert.equal(video.src, "blob:clip.mp4");
  await app.submit();
  assert.equal(request.url, "/api/clips/analyze");
  assert.equal(request.method, "POST");
  assert.equal(request.body.get("video"), file);
  const [card] = app.element("findings").children;
  assert.equal(card.dataset.state, "warning");
  assert.equal(card.children.at(-1).href, "https://www.fda.moph.go.th/");
  assert.match(card.children.at(-1).textContent, /2026-11-24/);
  const [button] = card.children[0].children;
  button.fire("click");
  assert.equal(video.currentTime, 4);
  assert.equal(video.paused, false);
  video.currentTime = 10.5;
  video.fire("timeupdate");
  assert.equal(video.paused, true);
});

test("changing files cancels the old request and a server error stays retryable", async () => {
  let finish;
  let first = true;
  const app = loadUpload(async () => {
    if (first) {
      first = false;
      return new Promise(resolve => { finish = resolve; });
    }
    return { ok: false, status: 422, json: async () => ({ detail: "The clip has no audio track." }) };
  });
  app.select("old.mp4");
  const pending = app.submit();
  app.select("new.mp4");
  finish({ ok: true, json: async () => ({ findings: [] }) });
  await pending;
  assert.equal(app.element("results").hidden, true);
  assert.deepEqual(app.urls, ["blob:old.mp4"]);
  await app.submit();
  assert.equal(app.element("error").textContent, "The clip has no audio track.");
  assert.equal(app.element("check").disabled, false);
});

test("an interrupted report displays checked windows and never claims completion", async () => {
  const app = loadUpload(async () => ({ ok: false, status: 429, json: async () => ({
    checkedWindows: 1, totalWindows: 4, findings: [],
    error: { startMs: 4000, endMs: 10500, detail: "The checker is busy. Try again." }
  }) }));
  app.select("clip.mp4");
  await app.submit();
  assert.equal(app.element("results-title").textContent, "Partial findings");
  assert.equal(app.element("no-findings").hidden, true);
  assert.match(app.element("status").textContent, /1 of 4/);
  assert.match(app.element("error").textContent, /00:04\.0–00:10\.5/);
  assert.equal(app.element("check").disabled, false);
});
