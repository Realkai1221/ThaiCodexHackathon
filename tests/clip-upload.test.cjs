const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { File } = require("node:buffer");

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
    document: { getElementById: element, createElement: node }, window: element("window"),
    fetch, URL: ObjectURL, File, performance, AbortController, FormData: class extends Map { append(key, value) { this.set(key, value); } }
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

test("Thai narration stops on retry, replay, native play, file replacement and page departure", async () => {
  const app = loadUpload(async () => ({ ok: true, json: async () => ({
    checkedWindows: 1, totalWindows: 1, findings: [
      { startMs: 0, endMs: 6500, state: "warning", detailTh: "คำอธิบาย" }
    ]
  }) }));
  let stops = 0;
  let explanation;
  app.element("window").clipNarration = {
    addTo(card, text) { explanation = text; },
    stop() { stops++; }
  };
  app.select("first.mp4");
  await app.submit();
  assert.equal(explanation, "คำอธิบาย");
  stops = 0;
  await app.submit();
  assert.equal(stops, 1);
  const card = app.element("findings").children[0];
  card.children[0].children[0].fire("click");
  assert.equal(stops, 2);
  app.element("preview").fire("play");
  assert.equal(stops, 3);
  app.select("replacement.mp4");
  assert.equal(stops, 4);
  app.element("window").fire("pagehide", { persisted: true });
  assert.equal(stops, 5);
});

test("upload previews the file, posts it as video, and replays a finding's time range", async () => {
  let request;
  const app = loadUpload(async (url, options) => {
    request = { url, ...options };
    return { ok: true, json: async () => ({ checkedWindows: 4, totalWindows: 4, findings: [{
      startMs: 4000, endMs: 10500, state: "warning", titleEn: "Official warning",
      transcript: "ครีมนี้ใช้รักษาข้ออักเสบได้ค่ะ", labelText: "Planty Life\nBody Cream",
      source: { titleTh: "ข้อมูลจาก อย.", title: "Thai FDA", date: "2026-11-24", url: "https://www.fda.moph.go.th/" }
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
  assert.match(card.children.at(-1).textContent, /ข้อมูลจาก อย\..*24 พฤศจิกายน 2569/);
  const evidence = card.children.find(child => child.tag === "dl");
  assert.equal(evidence.children[0].children[1].children[0].textContent, "ครีมนี้ใช้รักษาข้ออักเสบได้ค่ะ");
  assert.equal(evidence.children[1].children[1].textContent, "Planty Life\nBody Cream");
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
  assert.match(app.element("error").textContent, /The clip has no audio track\./);
  assert.equal(app.element("check").disabled, false);
});

test("an interrupted report displays checked windows and never claims completion", async () => {
  const app = loadUpload(async () => ({ ok: false, status: 429, json: async () => ({
    checkedWindows: 1, totalWindows: 4, findings: [],
    error: { startMs: 4000, endMs: 10500, detail: "The checker is busy. Try again." }
  }) }));
  app.select("clip.mp4");
  await app.submit();
  assert.match(app.element("results-title").textContent, /ผลที่ตรวจได้บางส่วน.*Partial findings/);
  assert.equal(app.element("no-findings").hidden, true);
  assert.match(app.element("status").textContent, /1 of 4/);
  assert.match(app.element("error").textContent, /00:04\.0–00:10\.5/);
  assert.equal(app.element("check").disabled, false);
});

test("choosing a sample sends its actual MP4 to the upload checker and allows retry", async () => {
  const bytes = fs.readFileSync(path.join(__dirname, "../web/upload/media/planty.mp4"));
  let checkedFile;
  const app = loadUpload(async (url, options) => {
    if (url === "./media/planty.mp4") return { ok: true, blob: async () => new Blob([bytes], { type: "video/mp4" }) };
    assert.equal(url, "/api/clips/analyze");
    assert.equal(options.method, "POST");
    checkedFile = options.body.get("video");
    return { ok: true, json: async () => ({ checkedWindows: 2, totalWindows: 2, findings: [] }) };
  });
  await app.element("sample-planty").fire("click");
  assert.equal(app.element("video-file").required, false);
  await app.element("preview").fire("loadedmetadata");
  assert.equal(checkedFile.name, "planty.mp4");
  assert.deepEqual(Buffer.from(await checkedFile.arrayBuffer()), bytes);
  assert.equal(app.element("check").disabled, false);
  assert.equal(app.element("results").hidden, false);
});

test("replacing a loading sample with a file keeps the user's preview and cancels the sample", async () => {
  let complete, signal;
  const app = loadUpload((url, options) => {
    assert.equal(url, "./media/sara.mp4");
    signal = options.signal;
    return new Promise(resolve => { complete = resolve; });
  });
  const loading = app.element("sample-sara").fire("click");
  app.select("my-video.mp4");
  assert.equal(signal.aborted, true);
  complete({ ok: true, blob: async () => new Blob(["late sample"]) });
  await loading;
  assert.equal(app.element("current-clip").textContent, "my-video.mp4");
  assert.equal(app.element("preview").src, "blob:my-video.mp4");
  assert.equal(app.element("video-file").required, true);
});
