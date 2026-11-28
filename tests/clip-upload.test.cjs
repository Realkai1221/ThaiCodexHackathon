const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { File } = require("node:buffer");

const readScript = filename => fs.readFileSync(path.join(__dirname, "../web/upload", filename), "utf8");
const script = ["messages.js", "upload.js"].map(readScript).join("\n");

function loadUpload(fetch, search = "", hostname = "localhost") {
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
  element("window").location = { search, hostname };
  const listeners = [];
  let locale = "th";
  element("window").clipLanguage = {
    get: () => locale,
    onChange: callback => listeners.push(callback),
    set(next) {
      locale = next;
      for (const callback of listeners) callback(next);
    }
  };
  vm.runInNewContext(script, {
    document: { getElementById: element, createElement: node }, window: element("window"),
    fetch, URL: ObjectURL, URLSearchParams, File, performance, AbortController, FormData: class extends Map { append(key, value) { this.set(key, value); } }
  });
  function select(name) {
    const file = { name, type: "video/mp4", size: 100 };
    element("video-file").files = [file];
    element("video-file").fire("change");
    element("preview").fire("loadedmetadata");
    return file;
  }
  const submit = () => element("upload-form").fire("submit", { preventDefault() {} });
  return { element, select, submit, urls, language: element("window").clipLanguage };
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
  assert.match(app.element("error").textContent, /ไม่พบเสียง/);
  app.language.set("en");
  assert.match(app.element("error").textContent, /choose a video with sound/i);
  assert.equal(app.element("check").disabled, false);
});

test("an interrupted report displays checked windows and never claims completion", async () => {
  const app = loadUpload(async () => ({ ok: false, status: 429, json: async () => ({
    checkedWindows: 1, totalWindows: 4, findings: [],
    error: { startMs: 4000, endMs: 10500, detail: "The checker is busy. Try again." }
  }) }));
  app.select("clip.mp4");
  await app.submit();
  assert.equal(app.element("results-title").textContent, "ผลที่ตรวจได้บางส่วน");
  app.language.set("en");
  assert.equal(app.element("results-title").textContent, "Partial findings");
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

test("GitHub Pages shows a saved example and keeps a viewer's own video local", async () => {
  const calls = [];
  const app = loadUpload(async (url) => {
    calls.push(url);
    if (url === "./media/sara-ad.mp4") return { ok: true, blob: async () => new Blob(["sample"], {type: "video/mp4"}) };
    assert.equal(url, "../examples/sara-ad-report.json");
    return { ok: true, json: async () => ({ checkedWindows: 3, totalWindows: 3, findings: [] }) };
  }, "", "realkai1221.github.io");
  app.element("window").clipLanguage.set("en");
  await app.element("sample-sara-ad").fire("click");
  await app.element("preview").fire("loadedmetadata");
  assert.equal(app.element("results").hidden, false);
  assert.match(app.element("status").textContent, /Saved result/);
  app.select("my-clip.mp4");
  await app.submit();
  assert.equal(app.element("results").hidden, true);
  assert.match(app.element("status").textContent, /ready to preview/);
  assert.deepEqual(calls, ["./media/sara-ad.mp4", "../examples/sara-ad-report.json"]);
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

test("switching language during and after a check preserves playback and original Thai evidence", async () => {
  let finish;
  let posts = 0;
  const app = loadUpload(() => {
    posts++;
    return new Promise(resolve => { finish = resolve; });
  });
  app.select("my Thai clip.mp4");
  const pending = app.submit();
  app.language.set("en");
  assert.equal(app.element("status").textContent, "Checking clip…");
  const transcript = "คำพูดจากคลิป";
  const labelText = "ฉลากยา";
  finish({ ok: true, json: async () => ({ checkedWindows: 1, totalWindows: 1, findings: [{
    startMs: 0, endMs: 4000, state: "warning", titleTh: "มีคำเตือน", titleEn: "Official warning",
    detailTh: "คำอธิบาย", detailEn: "The named lot has an alert.", transcript, labelText,
    source: { titleTh: "อย.", title: "Thai FDA", date: "2026-07-02", url: "https://www.fda.moph.go.th/" }
  }] }) });
  await pending;
  const card = () => app.element("findings").children[0];
  assert.equal(card().children[0].children.at(-1).textContent, "Official warning");
  assert.equal(card().children[1].textContent, "The named lot has an alert.");
  assert.match(card().children.at(-1).textContent, /Thai FDA.*2 July 2026/);
  assert.match(app.element("status").textContent, /1 window\. 1 finding/);
  const video = app.element("preview");
  video.currentTime = 2.5;
  const original = video.src;
  app.language.set("th");
  assert.equal(app.element("findings").children.length, 1);
  assert.equal(card().children[0].children.at(-1).textContent, "มีคำเตือน");
  assert.match(card().children.at(-1).textContent, /อย\..*2 กรกฎาคม 2569/);
  const evidence = card().children.find(child => child.tag === "dl");
  assert.equal(evidence.children[0].children[1].children[0].textContent, transcript);
  assert.equal(evidence.children[1].children[1].textContent, labelText);
  assert.equal(app.element("current-clip").textContent, "my Thai clip.mp4");
  assert.equal(video.currentTime, 2.5);
  assert.equal(video.src, original);
  assert.equal(posts, 1);
});

test("direct links fetch the bundled real ad and post it once to the upload checker", async () => {
  for (const id of ["planty-ad", "sara-ad"]) {
    const filename = id + ".mp4";
    const bytes = fs.readFileSync(path.join(__dirname, "../web/upload/media", filename));
    const requests = [];
    let uploaded;
    const app = loadUpload(async (url, options) => {
      requests.push([options.method || "GET", url]);
      if (url === "./media/" + filename) {
        return { ok: true, blob: async () => new Blob([bytes], { type: "video/mp4" }) };
      }
      uploaded = options.body.get("video");
      return { ok: true, json: async () => ({ checkedWindows: 1, totalWindows: 1, findings: [] }) };
    }, "?case=" + id);
    await new Promise(resolve => setImmediate(resolve));
    const video = app.element("preview");
    assert.equal(video.src, "blob:" + filename);
    assert.equal(app.element("source-" + id).hidden, false);
    await video.fire("loadedmetadata");
    assert.deepEqual(requests, [["GET", "./media/" + filename], ["POST", "/api/clips/analyze"]]);
    assert.equal(uploaded.name, filename);
    assert.deepEqual(Buffer.from(await uploaded.arrayBuffer()), bytes);
  }
});

test("FDA deep links still open and unrelated query values never fetch media", () => {
  const requests = [];
  const loading = url => { requests.push(url); return new Promise(() => {}); };
  for (const id of ["sidegra", "allergin", "../external", "https://example.com/ad.mp4", "sara", ""]) {
    loadUpload(loading, "?case=" + encodeURIComponent(id));
  }
  assert.deepEqual(requests, ["./media/sidegra.mp4", "./media/allergin.mp4"]);
});

test("separate claim and printed-label reviews keep their own sources and language", async () => {
  const source = { title: "Thai FDA", titleTh: "อย.", date: "2025-06-30", url: "https://ndi.fda.moph.go.th/" };
  const review = { titleTh: "เทียบฉลาก", titleEn: "Printed label comparison", detailTh: "ตรงเฉพาะฉลาก", detailEn: "Only the printed fields match.", source };
  const app = loadUpload(async () => ({ ok: true, json: async () => ({
    checkedWindows: 1, totalWindows: 1,
    findings: [{ startMs: 0, endMs: 6000, state: "unknown", titleTh: "ยังยืนยันไม่ได้", titleEn: "Unable to verify", claimReview: { ...review, titleEn: "Named treatment claim" } }],
    screenComparisons: [{ ...review, startMs: 2000, endMs: 3000, labelText: "SaRa\nPARACETAMOL TABLETS 500 mg" }]
  }) }));
  app.select("test.mp4");
  await app.submit();
  app.language.set("en");
  const [spoken, printed] = app.element("findings").children;
  assert.equal(spoken.dataset.state, "unknown");
  assert.equal(spoken.children[0].children.at(-1).textContent, "Named treatment claim");
  assert.equal(spoken.children.find(child => child.tag === "a").href, source.url);
  const identity = spoken.children.find(child => child.className === "identity-note");
  assert.match(identity.children[0].textContent, /identity unverified/);
  assert.equal(printed.dataset.state, "printed");
  assert.equal(printed.children[1].textContent, "Printed label comparison");
  assert.match(printed.children.at(-1).children[1].textContent, /PARACETAMOL TABLETS 500 mg/);
  printed.children[0].fire("click");
  assert.equal(app.element("preview").currentTime, 2);
});

test("a long, large video is checked one minute from the playhead and findings keep video time", async () => {
  let form;
  const app = loadUpload(async (url, options) => {
    form = options.body;
    return { ok: true, json: async () => ({ offsetMs: 90_000, durationMs: 60_000, checkedWindows: 15, totalWindows: 15,
      findings: [{ startMs: 121_000, endMs: 127_500, state: "unknown", titleEn: "Unable to verify" }] }) };
  });
  const preview = app.element("preview");
  preview.duration = 150;
  preview.currentTime = 121;
  const file = { name: "long-stream.mp4", type: "video/mp4", size: 1.8 * 1024 ** 3 };
  app.element("video-file").files = [file];
  app.element("video-file").fire("change");
  preview.fire("loadedmetadata");
  assert.equal(app.element("check").disabled, false);
  assert.equal(app.element("error").hidden, true);
  assert.match(app.element("status").textContent, /ตรวจ 1 นาที/);
  await app.submit();
  assert.equal(form.get("video"), file);
  assert.equal(form.get("start"), "90000"); // the last full minute of a 2:30 video
  assert.equal(app.element("results").hidden, false);
  assert.equal(app.element("findings").children.length, 1);

  const tooBig = loadUpload(async () => assert.fail("must not upload"));
  tooBig.element("video-file").files = [{ name: "huge.mp4", type: "video/mp4", size: 3 * 1024 ** 3 }];
  tooBig.element("video-file").fire("change");
  assert.equal(tooBig.element("error").hidden, false);
});

test("a Thai FDA lookup result links to the official record it came from", async () => {
  const app = loadUpload(async () => ({ ok: true, json: async () => ({ checkedWindows: 2, totalWindows: 2, fdaLookup: "record",
    findings: [{ startMs: 0, endMs: 6500, state: "unknown", scope: "live-product", titleTh: "พบข้อมูลในทะเบียน อย.",
      titleEn: "Found in the Thai FDA register", detailTh: "ทะเบียน", detailEn: "record",
      source: { url: "https://porta.fda.moph.go.th/FDA_SEARCH_ALL/PRODUCT/FRM_PRODUCT_FOOD.aspx?fdpdtno=1310044950241",
        title: "Thai FDA food record · checked", titleTh: "อย. · ตรวจทะเบียนอาหารเมื่อ", date: "2026-11-28" } }] }) }));
  app.select("vistra.mp4");
  await app.submit();
  const card = app.element("findings").children[0];
  const link = card.children.find(child => child.tag === "a");
  assert.ok(link, "the record link is shown");
  assert.match(link.href, /porta\.fda\.moph\.go\.th/);
});
