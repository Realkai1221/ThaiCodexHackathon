// Run from the repository root: node --test tests/live-printed-findings.test.cjs
// To exercise another checkout, set LIVE_EXTENSION_DIR to its extension/ directory.
// The worker, offscreen recorder, copy helpers and overlay run unmodified. Only browser
// APIs, time, and HTTP are simulated. The frame/audio blobs are tokens, not decodable
// media. OCR, speech recognition, permissions, real timing, and the appearance of the
// composited sign on YouTube require a separate check with the ads in Chrome.
const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const vm = require("node:vm");
const { randomUUID } = require("node:crypto");

const extensionDir = process.env.LIVE_EXTENSION_DIR || join(__dirname, "../extension");
const PRINT = "/analyze/printed-claim";
const AUDIO = "/analyze";
const planty = {
  state: "warning", scope: "printed-claim", printedQuote: "หยุดการอักเสบ", transcript: "",
  titleTh: "ข้อความโฆษณาขัดกับข้อมูลของ อย.", titleEn: "On-screen claim conflicts with Thai FDA findings",
  source: { title: "Thai Anti-Fake News Center · Thai FDA findings", titleTh: "ศูนย์ต่อต้านข่าวปลอม · ข้อมูลจาก อย.",
    url: "https://www.antifakenewscenter.com/ผลิตภัณฑ์สุขภาพ/planty-life/", date: "2026-11-24" }
};
const sara = {
  state: "match", scope: "printed-label", printedQuote: "SaRa\nPARACETAMOL TABLETS 500 mg", transcript: "",
  titleTh: "พาราเซตามอล 500 มก. ตรงทะเบียน", titleEn: "Printed paracetamol 500 mg per tablet matches the record",
  source: { title: "Thai FDA drug registration 1A 821/43", titleTh: "อย. · ทะเบียนยา 1A 821/43",
    url: "https://ndi.fda.moph.go.th/drug_detail/index/?rcno=4300821&rctype=1A&register=MUEgODIxLzQz", date: "2025-06-30" }
};
const spokenWarning = {
  state: "warning", scope: "spoken-claim", transcript: "แพลนตี้ไลฟ์รักษาโรคข้อได้", source: planty.source
};
const spokenMatch = {
  state: "match", transcript: "ซาร่ามีพาราเซตามอล 500 มิลลิกรัมต่อเม็ด", source: sara.source
};
// Mock analyzer response. The fixture exercises how the extension presents a registry
// result that identifies a candidate product but cannot corroborate the claimed benefit.
const unresolved = {
  state: "unknown", scope: "live-product", titleTh: "ยังยืนยันไม่ได้", titleEn: "Unable to verify",
  detailTh: "ข้อมูลทะเบียนยังยืนยันสรรพคุณที่อ้างไม่ได้", detailEn: "The record cannot establish the claimed benefit.",
  observedProduct: "VISTRA Magnesium Bisglycinate", healthClaimHeard: true,
  transcript: "ช่วยให้ผ่อนคลายแล้วก็นอนหลับ", sourceStatus: "record",
  source: { title: "Thai FDA food record · checked", titleTh: "อย. · ตรวจทะเบียนอาหารเมื่อ",
    url: "https://porta.fda.moph.go.th/FDA_SEARCH_ALL/PRODUCT/FRM_PRODUCT_FOOD.aspx?fdpdtno=1310044950241",
    date: "2026-11-28" }
};

// Drain promise continuations (including serialized worker messages) between timer tasks.
const settle = () => new Promise(resolve => setImmediate(resolve));
function createClock() {
  let now = 0, nextId = 0;
  const timers = new Map();
  return {
    performance: { now: () => now },
    setTimeout(callback, delay) {
      const id = ++nextId;
      timers.set(id, { at: now + delay, callback });
      return id;
    },
    clearTimeout: id => timers.delete(id),
    async until(ready, failure) {
      const deadline = now + 20000;
      await settle();
      while (!ready()) {
        const next = [...timers.entries()].sort((a, b) => a[1].at - b[1].at)[0];
        assert.ok(next && next[1].at <= deadline, failure);
        const [id, timer] = next;
        timers.delete(id);
        now = timer.at;
        timer.callback();
        await settle();
      }
    }
  };
}

function runScript(file, context) {
  const filename = join(extensionDir, file);
  vm.runInContext(readFileSync(filename, "utf8"), context, { filename });
}

function captureMedia(clock) {
  const preview = { videoWidth: 1280, videoHeight: 720, readyState: 4, play: async () => {} };
  const pixels = new Uint8ClampedArray(64 * 36 * 4);
  const drawing = { drawImage() {}, fillRect() {}, getImageData: () => ({ data: pixels }) };
  const track = { addEventListener() {}, stop() {} };
  const media = { getTracks: () => [track, track], getVideoTracks: () => [track], getAudioTracks: () => [track] };
  return {
    document: {
      getElementById: () => preview,
      createElement: () => ({
        getContext: () => drawing,
        toBlob: (resolve, type) => resolve(new Blob(["frame at " + clock.performance.now()], { type }))
      })
    },
    navigator: { mediaDevices: { getUserMedia: async () => media } },
    MediaStream: class {},
    AudioContext: class {
      createMediaStreamSource() { return { connect() {} }; }
      async resume() {}
      async close() {}
    },
    MediaRecorder: class {
      constructor(_stream, { mimeType }) { this.mimeType = mimeType; }
      start() { this.state = "recording"; }
      stop() {
        this.state = "inactive";
        this.ondataavailable({ data: new Blob(["recorded window"], { type: this.mimeType }) });
        void this.onstop();
      }
    }
  };
}

function makePage(runtime, visibleVideo) {
  const nodes = new Map();
  const documentEvents = new Map();
  const select = name => nodes.get("." + name);
  const rectangle = (width, height) => ({ left: 0, top: 0, right: width, bottom: height, width, height });

  // Index the extension's static shadow markup so removing an element or
  // disconnecting a click handler is observable. Geometry is fixed in this test.
  class Element {
    children = [];
    dataset = {};
    textContent = "";
    hidden = false;
    events = new Map();
    addEventListener(name, handler) { this.events.set(name, handler); }
    click() { return this.events.get("click")?.(); }
    contains(node) { return this.children.some(child => child === node || child.contains(node)); }
    setAttribute(name, value) { this[name] = value; }
    removeAttribute(name) { delete this[name]; }
  }
  const shadow = {
    set innerHTML(markup) {
      const stack = [new Element()];
      const html = markup.replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, "");
      for (const [tag, closing, attrs] of html.matchAll(/<(\/?)[\w-]+\b([^>]*)>/g)) {
        if (closing) { stack.pop(); continue; }
        const node = new Element();
        node.hidden = /\shidden\b/.test(attrs);
        node.dataset.kind = attrs.match(/\sdata-kind="([^"]+)"/)?.[1];
        const classes = attrs.match(/\sclass="([^"]+)"/)?.[1].split(/\s+/) || [];
        for (const name of classes) nodes.set("." + name, node);
        stack.at(-1).children.push(node);
        if (!tag.endsWith("/>")) stack.push(node);
      }
    },
    querySelector: selector => nodes.get(selector) || null,
    addEventListener() {}
  };
  const host = Object.assign(new Element(), {
    isConnected: false, style: { setProperty() {} }, attachShadow: () => shadow,
    getBoundingClientRect: () => rectangle(180, 40),
    remove() { this.isConnected = false; }
  });
  class HTMLVideoElement {
    isConnected = true;
    getBoundingClientRect() { return rectangle(1280, 720); }
  }
  const video = new HTMLVideoElement();
  const document = {
    createElement: () => host,
    documentElement: { append(element) { element.isConnected = true; } },
    querySelectorAll: selector => selector === "video" && visibleVideo ? [video] : [],
    addEventListener(name, handler) { documentEvents.set(name, handler); }
  };
  const window = {
    innerWidth: 1280, innerHeight: 720, addEventListener() {},
    matchMedia: () => ({ matches: false, addEventListener() {} })
  };
  return {
    globals: {
      chrome: { runtime }, window, document, URL, HTMLVideoElement,
      getComputedStyle: () => ({ visibility: "visible", opacity: "1" }),
      ResizeObserver: class { observe() {} },
      requestAnimationFrame(callback) { queueMicrotask(callback); return 1; }
    },
    sign() {
      return {
        connected: host.isConnected, kind: select("wrap")?.dataset.kind,
        symbol: select("symbol")?.textContent, quote: select("quote")?.textContent,
        titleTh: select("thai")?.textContent, titleEn: select("english")?.textContent,
        product: select("product")?.textContent, productHidden: select("product")?.hidden,
        quoteHidden: select("quote")?.hidden, sourceHref: select("source")?.href,
        sourceHidden: select("source")?.hidden, sourceText: select("source")?.textContent,
        panelHidden: select("panel")?.hidden
      };
    },
    setVideoVisible: value => { visibleVideo = value; },
    seek: () => documentEvents.get("seeking")({ target: video }),
    stop: () => select("end").click(),
    expand: () => select("toggle").click()
  };
}

function messagePort() {
  let listener;
  return {
    onMessage: { addListener(fn) { listener = fn; } },
    receive(message, sender) {
      return new Promise(resolve => {
        const respond = value => resolve(structuredClone(value));
        if (listener?.(structuredClone(message), sender, respond) !== true) resolve();
      });
    }
  };
}

async function startLive({ liveSources = true, visibleVideo = true } = {}) {
  const clock = createClock();
  const worker = messagePort(), recorder = messagePort(), tab = messagePort();
  const id = "checker";
  const getURL = file => "chrome-extension://" + id + "/" + file;
  const tabInfo = { id: 41, url: "https://www.youtube.com/watch?v=test", title: "Test video" };
  const viewer = { id, tab: tabInfo, url: tabInfo.url, documentId: "video-document" };
  const popup = message => worker.receive(message, { id, url: getURL("popup.html") });
  const page = makePage({ id, onMessage: tab.onMessage, sendMessage: message => worker.receive(message, viewer) }, visibleVideo);
  const pageContext = vm.createContext(page.globals);
  const requests = [], signs = [], storage = {};
  let open = false;

  function fetch(url, options) {
    const route = new URL(url).pathname;
    if (route === "/health") return Promise.resolve({
      ok: true, json: async () => ({ status: "ready", printedClaims: true, ...(liveSources == null ? {} : { liveSources }) })
    });
    // Hold each real outbound POST independently. An aborted request can still deliver
    // a queued reply in these tests, so cancellation cannot make a stale-result test pass.
    return new Promise(resolve => requests.push({
      route, options,
      async respond(json) {
        resolve({ ok: true, status: 200, json: async () => structuredClone(json) });
        await settle();
      }
    }));
  }
  const event = { addListener() {} };
  const chrome = {
    runtime: {
      id, getURL, onMessage: worker.onMessage,
      getContexts: async () => open ? [{ documentUrl: getURL("offscreen.html") }] : [],
      sendMessage: message => recorder.receive(message, { id })
    },
    storage: { session: {
      get: async key => ({ [key]: structuredClone(storage[key]) }),
      set: async values => Object.assign(storage, structuredClone(values))
    } },
    tabs: {
      query: async () => [tabInfo], onUpdated: event, onRemoved: event,
      async sendMessage(tabId, message, options) {
        assert.equal(tabId, tabInfo.id);
        if (options?.documentId) assert.equal(options.documentId, viewer.documentId);
        const response = await tab.receive(message, { id });
        if (message.type === "SHOW_STATE") {
          const sign = page.sign();
          signs.push(sign.connected ? sign : null);
        }
        return response;
      }
    },
    scripting: { executeScript: async ({ files }) => {
      for (const file of files) runScript(file, pageContext);
      return [{ documentId: viewer.documentId }];
    } },
    tabCapture: { getMediaStreamId: async () => "selected-tab-stream" },
    offscreen: {
      async createDocument() {
        open = true;
        const runtime = { id, onMessage: recorder.onMessage,
          sendMessage: message => worker.receive(message, { id, url: getURL("offscreen.html") }) };
        runScript("offscreen.js", vm.createContext({ chrome: { runtime }, ...captureMedia(clock),
          ...clock, fetch, AbortController, Blob, FormData }));
      },
      // Keep already queued replies runnable after Stop; the tab must stay cleared.
      async closeDocument() { open = false; }
    },
    action: { setBadgeText: async () => {} }, commands: { onCommand: event }
  };
  runScript("background.js", vm.createContext({ chrome, ...clock, fetch, AbortSignal, crypto: { randomUUID } }));
  const started = await popup({ type: "START", tabId: tabInfo.id });
  assert.equal(started?.status, "monitoring", started?.message || started?.error);
  await settle();
  assert.equal(page.sign().connected, true, "Start attaches the overlay to the selected tab");

  async function takeRequest(route) {
    await clock.until(() => requests.some(r => r.route === route),
      "No POST " + route + " from the running extension within 20 s of simulated playback");
    const [request] = requests.splice(requests.findIndex(r => r.route === route), 1);
    assert.equal(request.options.method, "POST");
    return request;
  }
  return { page, signs, clock, takeRequest, state: () => popup({ type: "GET_STATE" }) };
}

function assertSign(page, expected) {
  const sign = page.sign();
  assert.equal(sign.connected, true);
  assert.equal(sign.kind, expected.state);
  assert.equal(sign.symbol, { warning: "⚠", match: "✓", unknown: "?" }[expected.state]);
  if (sign.panelHidden) page.expand();
  const panel = page.sign();
  assert.equal(panel.panelHidden, false);
  assert.equal(panel.quoteHidden, false, "the explanation shows the evidence quote");
  assert.ok(panel.quote.includes(expected.printedQuote || expected.transcript), panel.quote);
  assert.equal(panel.sourceHidden, false);
  assert.equal(panel.sourceHref, new URL(expected.source.url).href);
  assert.ok(panel.sourceText.includes(expected.source.titleTh), panel.sourceText);
}

// A baseline control distinguishes a missing printed poll from a broken capture harness.
test("a recorded audio warning reaches the overlay while printed replies are withheld", async () => {
  const live = await startLive();
  const request = await live.takeRequest(AUDIO);
  await request.respond(spokenWarning);
  assertSign(live.page, spokenWarning);
});

test("a visible video automatically shows an amber sign with the spoken claim, product and official source", async () => {
  const live = await startLive();
  const audio = await live.takeRequest(AUDIO);
  assert.equal(audio.options.body.get("liveSources"), "true");
  await audio.respond(unresolved);
  const sign = live.page.sign();
  assert.equal(sign.kind, "unknown");
  assert.equal(sign.titleTh, unresolved.titleTh);
  assert.equal(sign.titleEn, "Unable to verify");
  assert.equal(sign.panelHidden, true);
  assertSign(live.page, unresolved);
  assert.equal(live.page.sign().productHidden, false);
  assert.ok(live.page.sign().product.includes(unresolved.observedProduct));
  assert.equal((await live.state()).finding.sourceStatus, "record");
});

for (const [condition, capability, startVisible, endVisible] of [
  ["the analyzer does not advertise it", null, true, true],
  ["the video is missing from the starting frame", true, false, true],
  ["the video is missing from the ending frame", true, true, false],
  ["there is no visible video", true, false, false]
]) {
  test("the recorder omits live source lookup when " + condition, async () => {
    const live = await startLive({ liveSources: capability, visibleVideo: startVisible });
    live.page.setVideoVisible(endVisible);
    const audio = await live.takeRequest(AUDIO);
    assert.equal(audio.options.body.has("liveSources"), false);
  });
}

for (const [printed, expected] of [[planty, planty], [sara, unresolved]]) {
  for (const printedFirst of [true, false]) {
    const order = printedFirst ? "printed reply first" : "spoken reply first";
    test("unverified health claim and " + printed.scope + " keep " + expected.state + " (" + order + ")", async () => {
      const live = await startLive();
      const printedRequest = await live.takeRequest(PRINT);
      const audioRequest = await live.takeRequest(AUDIO);
      const replyPrint = () => printedRequest.respond({ finding: printed });
      const replySpeech = () => audioRequest.respond(unresolved);
      const replies = printedFirst ? [replyPrint, replySpeech] : [replySpeech, replyPrint];
      for (const reply of replies) await reply();
      assertSign(live.page, expected);
      const kinds = live.signs.map(sign => sign?.kind);
      const firstExpected = kinds.indexOf(expected.state);
      assert.notEqual(firstExpected, -1);
      assert.ok(kinds.slice(firstExpected).every(kind => kind === expected.state));
    });
  }
}

for (const labelState of ["unknown", "match"]) {
  test("a label-only " + labelState + " followed by printed green preserves the spoken claim until its original expiry", async () => {
    const live = await startLive();
    const firstAudio = await live.takeRequest(AUDIO);
    const originalDeadline = live.clock.performance.now() + 20000;
    await firstAudio.respond(unresolved);
    assertSign(live.page, unresolved);

    const labelWindow = await live.takeRequest(AUDIO);
    await labelWindow.respond({
      ...unresolved, state: labelState, transcript: "", healthClaimHeard: false,
      titleTh: "ข้อมูลฉลาก", titleEn: "Label detail"
    });
    const printed = await live.takeRequest(PRINT);
    await printed.respond({ finding: sara });
    assertSign(live.page, unresolved);
    assert.deepEqual((await live.state()).finding, unresolved);

    await live.clock.until(() => live.page.sign().kind === "quiet", "The original spoken finding did not expire");
    const clearedAt = live.clock.performance.now();
    assert.ok(clearedAt >= originalDeadline && clearedAt <= originalDeadline + 300,
      "The spoken claim must clear at the first recorder tick after its own deadline");
  });
}

for (const [product, finding] of [["Planty", planty], ["SARA", sara]]) {
  test(product + " printed finding reaches the sign with its quote and source", async () => {
    const live = await startLive();
    const request = await live.takeRequest(PRINT);
    for (const field of ["startFrame", "frame"]) {
      const frame = request.options.body.get(field);
      assert.ok(frame?.size > 0 && frame.type === "image/jpeg", "missing JPEG " + field);
    }
    await request.respond({ finding });
    await live.clock.until(() => live.page.sign().kind === finding.state,
      "The overlay did not show the " + finding.state + " sign");
    const { finding: published } = await live.state();
    assert.equal(published?.scope, finding.scope);
    assert.equal(published.printedQuote, finding.printedQuote);
    assert.deepEqual(published.source, finding.source);
    assertSign(live.page, finding);
  });
}

test("an inconclusive printed response and quiet audio never show a green sign", async () => {
  const live = await startLive();
  const printed = await live.takeRequest(PRINT);
  await printed.respond({ finding: null });
  const audio = await live.takeRequest(AUDIO);
  await audio.respond({ state: "quiet", source: null, transcript: "" });
  assert.equal((await live.state()).status, "monitoring");
  assert.equal(live.page.sign().connected, true);
  assert.ok(live.signs.every(sign => sign?.kind !== "match" && sign?.symbol !== "✓"),
    "An inconclusive observation briefly displayed a match");
});

// Printed polls and recorded audio windows can be in flight for the same scene.
// Release both replies at the same clock time, in each order, with either route winning.
for (const [printed, speech] of [[planty, spokenMatch], [sara, spokenWarning]]) {
  for (const warningFirst of [true, false]) {
    const order = warningFirst ? "warning first" : "match first";
    test(printed.scope + " and overlapping speech keep the warning (" + order + ")", async () => {
      const live = await startLive();
      const printRequest = await live.takeRequest(PRINT);
      const audioRequest = await live.takeRequest(AUDIO);
      assert.ok(!printRequest.options.signal?.aborted, "Both analysis windows must still be in flight");
      const replyPrint = () => printRequest.respond({ finding: printed });
      const replyAudio = () => audioRequest.respond(speech);
      const printWarns = printed.state === "warning";
      const warning = printWarns ? printed : speech;
      const replies = printWarns === warningFirst ? [replyPrint, replyAudio] : [replyAudio, replyPrint];
      for (const reply of replies) await reply();
      assertSign(live.page, warning);
      const shown = live.signs.map(sign => sign?.kind);
      const firstWarning = shown.indexOf("warning");
      assert.notEqual(firstWarning, -1);
      assert.ok(!shown.slice(firstWarning).includes("match"), "A match displaced the warning");
    });
  }
}

for (const action of ["seek", "stop"]) {
  test("a printed result delivered after " + action + " cannot revive a sign", async () => {
    const live = await startLive();
    const stale = await live.takeRequest(PRINT);
    const audio = await live.takeRequest(AUDIO);
    await audio.respond(spokenMatch);
    assertSign(live.page, spokenMatch);
    assert.ok(!stale.options.signal?.aborted, "The printed request must still be live before " + action);
    const before = live.signs.length;
    await live.page[action]();
    const cleared = await live.state(); // Wait for the viewer's message to go through the worker.
    const monitoring = action === "seek";
    assert.equal(cleared.active, monitoring);
    assert.equal(cleared.finding, null);
    assert.equal(live.page.sign().connected, monitoring);
    if (monitoring) assert.ok(!["warning", "match"].includes(live.page.sign().kind));
    await stale.respond({ finding: monitoring ? sara : planty });
    const current = await live.state();
    assert.equal(current.status, monitoring ? "monitoring" : "idle");
    assert.equal(current.finding, null);
    assert.equal(live.page.sign().connected, monitoring);
    assert.ok(live.signs.slice(before).every(sign => !sign || !["warning", "match"].includes(sign.kind)),
      "The old response reached the sign after " + action);
  });
}
