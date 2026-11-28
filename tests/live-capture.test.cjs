// Run from the repository root: node --test tests/live-capture.test.cjs
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

function loadRecorder(document, runtime, fetch) {
  const context = vm.createContext({
    document, chrome: { runtime: { onMessage: { addListener() {} }, ...runtime } },
    fetch, AbortController, FormData, Blob, performance, setTimeout, clearTimeout
  });
  const script = fs.readFileSync(path.join(__dirname, "../extension/offscreen.js"), "utf8");
  vm.runInContext(script, context);
  return context;
}

test("each recording uploads the label snapshots from its own start and end", async () => {
  let label = "first label", sent;
  const pixels = { drawImage() {}, getImageData: () => ({ data: new Uint8ClampedArray(64 * 36 * 4) }) };
  const context = loadRecorder({
    getElementById: () => ({ videoWidth: 320, videoHeight: 180, readyState: 4 }),
    createElement: () => ({
      getContext: () => pixels,
      toBlob: (resolve, type) => resolve(new Blob([label], { type }))
    })
  }, { sendMessage: async () => ({ viewport: { width: 320, height: 180 } }) },
  async (_url, { body }) => { sent = body; return { status: 429 }; });
  context.MediaRecorder = class {
    start() { this.state = "recording"; }
  };
  const session = { id: "test", generation: 0, lastSubmittedEnd: -1, recorders: new Set() };
  await context.checkScene(session);
  context.recordWindow(session);
  const [recorder] = session.recorders;
  label = "second label";
  recorder.ondataavailable({ data: new Blob(["voice"]) });
  await recorder.onstop();
  assert.equal(await sent.get("audio").text(), "voice");
  assert.equal(await sent.get("startFrame").text(), "first label");
  assert.equal(await sent.get("frame").text(), "second label");
  assert.equal(sent.get("startFrame").type, "image/jpeg");
});

test("a localized label change clears a static product card without treating continuous motion as a cut", () => {
  let time = 0, image = new Uint8ClampedArray(64 * 36 * 4);
  const context = loadRecorder({
    getElementById: () => ({}),
    createElement: () => ({ getContext: () => ({ drawImage() {}, getImageData: () => ({ data: image }) }) })
  }, {});
  context.performance = { now: () => time };
  const session = {};
  const sample = (delta, cells) => {
    time += 650;
    image = image.slice();
    for (let i = 0; i < cells * 4; i++) image[i] += delta;
    return context.sceneChanged(session);
  };
  assert.equal(sample(0, 0), false);
  assert.equal(sample(0, 0), false);
  assert.equal(sample(60, 180), true);
  for (let i = 0; i < 5; i++) assert.equal(sample(i % 2 ? -30 : 30, 180), false);
});

test("camera cuts keep the narrator's audio but never carry a visual verdict across products", async () => {
  const media = new Blob(["sample"]);
  let body, response, recorder, view;
  const runtime = { sendMessage: async message => { view = message; } };
  const app = loadRecorder({
    getElementById: () => ({}),
    createElement: () => ({ getContext: () => ({}), toBlob: resolve => resolve(media) })
  }, runtime, async (_url, options) => {
    body = options.body;
    return { ok: true, json: async () => response };
  });
  app.MediaRecorder = class {
    constructor() { recorder = this; }
    start() { this.state = "recording"; }
    stop() { this.state = "inactive"; }
  };
  app.checkScene = async () => true;
  const s = { id: "test", generation: 0, audioEpoch: 0, lastSubmittedEnd: -1, recorders: new Set() };
  app.recordWindow(s);
  app.reset(s, false, true);
  assert.equal(recorder.state, "recording");
  recorder.ondataavailable({ data: media });
  response = { state: "match" };
  await recorder.onstop();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(body.get("mixedScene"), "true");
  assert.equal(view.finding, null);
  response = { state: "warning", scope: "spoken-claim" };
  await app.analyze(s, { audio: media, startFrame: media, frame: media, ended: performance.now(), generation: s.generation, mixedScene: true });
  assert.equal(view.finding.scope, "spoken-claim");
  app.recordWindow(s);
  app.reset(s); // A user seek must discard even speech.
  assert.equal(recorder.state, "inactive");
  await recorder.onstop();
  assert.equal(s.finding, null);
});

test("a two-frame printed warning survives inconclusive speech but a late result cannot follow a seek", async () => {
  const media = new Blob(["frame"]);
  const printed = { state: "warning", scope: "printed-claim", printedQuote: "หยุดการอักเสบ" };
  let complete, view;
  const app = loadRecorder({
    getElementById: () => ({}), createElement: () => ({ getContext: () => ({}) })
  }, { sendMessage: async message => { view = message; } }, async url => {
    if (url.endsWith("/printed-claim")) return new Promise(resolve => { complete = resolve; });
    return { ok: true, json: async () => ({ state: "unknown" }) };
  });
  const s = { id: "test", generation: 0, recorders: new Set() };
  app.checkScene = async () => true;
  const finish = () => complete({ ok: true, json: async () => ({ finding: printed }) });
  const check = () => app.checkPrintedPair(s, media, media, performance.now());
  const pending = check();
  await new Promise(resolve => setImmediate(resolve));
  finish();
  await pending;
  assert.equal(view.finding.printedQuote, printed.printedQuote);
  await app.analyze(s, { audio: media, startFrame: media, frame: media, ended: performance.now(), generation: s.generation });
  assert.equal(view.finding, printed);
  const late = check();
  await new Promise(resolve => setImmediate(resolve));
  app.reset(s);
  finish();
  await late;
  assert.equal(s.finding, null);
});

test("only a recent named spoken warning may finish across edits in the same audio session", async () => {
  const media = new Blob(["frame"]);
  for (const [scope, age, seek, expected] of [
    ["spoken-claim", 5300, false, true], ["spoken-claim", 10100, false, false],
    ["printed-claim", 1800, false, false], ["spoken-claim", 1800, true, false]
  ]) {
    let finish;
    const app = loadRecorder({
      getElementById: () => ({}), createElement: () => ({ getContext: () => ({}) })
    }, { sendMessage: async () => {} }, () => new Promise(resolve => { finish = resolve; }));
    app.performance = { now: () => age };
    app.checkScene = async () => true;
    const s = { id: "test", generation: 2, recorders: new Set() };
    const pending = app.analyze(s, { audio: media, startFrame: media, frame: media, ended: 0,
      generation: s.generation, mixedScene: true });
    app.reset(s, false, !seek);
    app.reset(s, false, true);
    finish({ ok: true, json: async () => ({ state: "warning", scope }) });
    await pending;
    assert.equal(Boolean(s.finding), expected);
    if (expected) assert.equal(s.findingExpires, 10000);
  }
});

test("the badge mask aligns with the viewport inside Chrome's letterboxed frame", async () => {
  const drawing = [], masks = [];
  const pixels = { drawImage: (...args) => drawing.push(args), fillRect: (...args) => masks.push(args) };
  const document = {
    getElementById: () => ({ videoWidth: 800, videoHeight: 600, readyState: 4 }),
    createElement: () => ({ getContext: () => pixels })
  };
  const layout = {
    viewport: { width: 756, height: 413 },
    videoRect: { x: 0, y: 0, width: 1, height: 1 },
    overlayRect: { x: 543 / 756, y: 12 / 413, width: 201 / 756, height: 36 / 413 }
  };
  const context = loadRecorder(document, { sendMessage: async () => layout });
  assert.equal(await context.drawFrame({ id: "test" }), true);
  const [, , sourceY] = drawing[0];
  const [left, top, width, height] = masks[0];
  assert.ok(sourceY > 80 && sourceY < 83);
  assert.ok(left <= 575 && left + width >= 787);
  assert.ok(sourceY + top <= 93 && sourceY + top + height >= 130);
});

test("zoom preserves the finding, discards mixed-layout windows, and still detects the next product", async () => {
  let time = 0, shade = 0;
  const layout = {
    viewport: { width: 1280, height: 800 },
    videoRect: { x: 0.1, y: 0.2, width: 0.5, height: 0.4 },
    overlayRect: { x: 0.1, y: 0.1, width: 0.2, height: 0.08 }
  };
  const notifications = [];
  const pixels = { drawImage() {}, fillRect() {},
    getImageData: () => ({ data: new Uint8ClampedArray(64 * 36 * 4).fill(shade) }) };
  const recorder = loadRecorder({
    getElementById: () => ({ videoWidth: 1280, videoHeight: 800, readyState: 4 }),
    createElement: () => ({ getContext: () => pixels })
  }, { sendMessage: async message => {
    if (message.type === "GET_LAYOUT") return layout;
    notifications.push(message);
  } });
  recorder.performance = { now: () => time };
  const warning = { state: "warning" };
  const window = { state: "recording", stop() { this.state = "inactive"; } };
  const session = { id: "test", generation: 1, recorders: new Set([window]), request: new AbortController(),
    pending: {}, finding: warning, findingExpires: 20000 };
  assert.equal(await recorder.checkScene(session), true);
  time = 2000;
  layout.viewport = { width: 640, height: 400 };
  layout.videoRect = { x: 0.08, y: 0.32, width: 0.80, height: 0.45 };
  shade = 255;
  assert.equal(await recorder.checkScene(session), false);
  assert.equal(window.state, "inactive");
  assert.equal(session.request.signal.aborted, true);
  assert.equal(session.pending, null);
  assert.equal(session.generation, 2);
  assert.equal(session.findingExpires, 20000);
  assert.equal(notifications.at(-1).finding, warning);
  assert.equal(session.overlayHistory.length, 0);
  time = 2600;
  assert.equal(await recorder.checkScene(session), false);
  time = 3400;
  assert.equal(await recorder.checkScene(session), true);
  assert.equal(session.finding, warning);
  // Scrolling shifts the player within an unchanged viewport; cut detection stays active.
  time = 4100;
  layout.videoRect.y -= 0.1;
  shade = 80;
  assert.equal(await recorder.checkScene(session), false);
  assert.equal(notifications.at(-1).type, "CLEAR");
  assert.equal(session.finding, null);
});

test("a busy analyzer and a late reply from the previous product leave capture running", async () => {
  const findings = [];
  let completeRequest;
  const pixels = {
    drawImage() {},
    getImageData: () => ({ data: new Uint8ClampedArray(64 * 36 * 4) })
  };
  const context = loadRecorder({
    getElementById: () => ({ videoWidth: 320, videoHeight: 180, readyState: 4 }),
    createElement: () => ({ getContext: () => pixels })
  }, {
    sendMessage: async message => {
      if (message.type === "GET_LAYOUT") return { viewport: { width: 320, height: 180 } };
      findings.push(message.type);
    }
  }, () => new Promise(resolve => { completeRequest = resolve; }));
  const session = { id: "test", generation: 0, recorders: new Set() };
  const window = () => ({
    audio: new Blob(["voice"]), startFrame: new Blob(["start label"]), frame: new Blob(["end label"]),
    generation: session.generation, ended: performance.now()
  });
  const warning = { ok: true, status: 200, json: async () => ({ state: "warning" }) };

  const oldRequest = context.analyze(session, window());
  context.reset(session);
  completeRequest(warning);
  await oldRequest;
  assert.deepEqual(findings, []);

  const busy = context.analyze(session, window());
  completeRequest({ status: 429, ok: false });
  await busy;
  assert.deepEqual(findings, ["BUSY"]);

  const fresh = context.analyze(session, window());
  completeRequest(warning);
  await fresh;
  assert.deepEqual(findings, ["BUSY", "FINDING"]);
});

test("checking the scene continues during read-aloud, without recording speech", async () => {
  let checked = false, recorded = false;
  const context = loadRecorder({
    getElementById: () => ({}), createElement: () => ({ getContext: () => ({}) })
  }, {});
  context.checkScene = async () => { checked = true; return true; };
  context.recordWindow = () => { recorded = true; };
  const session = { id: "test", speaking: true, recorders: new Set(), nextWindow: 0 };
  await context.tick(session);
  clearTimeout(session.tick);
  assert.equal(checked, true);
  assert.equal(recorded, false);
});

test("an old sign expires while a newer analysis is outstanding", async () => {
  const notifications = [];
  const context = loadRecorder({
    getElementById: () => ({}), createElement: () => ({ getContext: () => ({}) })
  }, { sendMessage: async message => { notifications.push(message.type); } });
  context.checkScene = async () => false;
  context.performance = { now: () => 21000 };
  const session = { id: "test", findingExpires: 20000, request: new AbortController() };
  await context.tick(session);
  clearTimeout(session.tick);
  assert.deepEqual(notifications, ["CLEAR"]);
  assert.equal(session.findingExpires, 0);
});

function createLiveCapture() {
  const base = "chrome-extension://test/";
  const session = { id: "test", generation: 0, recorders: new Set(), nextWindow: Infinity };
  let capture = { id: session.id, active: true, tabId: 1, documentId: "doc", finding: null };
  let time = 1000, response, workerListener, recorderListener;
  const recorderSender = { id: "test", url: base + "offscreen.html" };
  const viewer = { id: "test", tab: { id: 1 }, documentId: "doc" };
  const event = { addListener() {} };
  const chrome = {
    runtime: {
      id: "test", getURL: path => base + path,
      onMessage: { addListener(fn) { workerListener = fn; } },
      sendMessage: async message => {
        if (message.target === "recorder") {
          return new Promise(resolve => recorderListener(message, { id: "test" }, resolve));
        }
      }
    },
    storage: { session: { get: async () => ({ capture }), set: async data => { capture = data.capture; } } },
    tabs: { sendMessage: async () => {}, onRemoved: event, onUpdated: event },
    action: { setBadgeText: async () => {} }, commands: { onCommand: event }
  };
  const send = (message, sender) => new Promise(resolve => workerListener(message, sender, resolve));
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "../extension/background.js"), "utf8"), { chrome });
  const recorder = loadRecorder({
    getElementById: () => ({}), createElement: () => ({ getContext: () => ({}) })
  }, {
    id: "test",
    onMessage: { addListener(fn) { recorderListener = fn; } },
    sendMessage: message => send(message, recorderSender)
  }, async () => response);
  recorder.testSession = session;
  vm.runInContext("current = testSession", recorder);
  recorder.performance = { now: () => time };
  recorder.checkScene = async () => true;

  async function observe(state, ended = time) {
    response = state === "busy" ? { status: 429 } : { status: 200, ok: true, json: async () => ({ state }) };
    const media = new Blob(["test"]);
    await recorder.analyze(session, { audio: media, startFrame: media, frame: media, generation: session.generation, ended });
  }
  async function tick() {
    session.nextWindow = Infinity;
    await recorder.tick(session);
    clearTimeout(session.tick);
  }
  const speak = active => send({ type: "READ_ALOUD", active }, viewer);
  return {
    session,
    observe,
    tick,
    speak,
    setTime(value) { time = value; },
    get capture() { return capture; },
    fromRecorder: message => send(message, recorderSender),
    seek: () => send({ type: "RESET_SEGMENT" }, viewer)
  };
}

test("a single spoken claim stays in the worker through quiet windows and listening, up to its original deadline", async () => {
  const live = createLiveCapture();
  const { session, observe, tick, speak, setTime } = live;
  await observe("warning");
  const deadline = session.findingExpires;
  assert.equal(deadline, 21000);
  setTime(5000);
  await observe("quiet");
  assert.equal(live.capture.finding.state, "warning");
  setTime(9000);
  await observe("busy");
  assert.equal(live.capture.finding.state, "warning");
  assert.equal(live.capture.waiting, false);
  await speak(true);
  setTime(14000);
  await speak(false);
  assert.equal(live.capture.finding.state, "warning");
  await observe("quiet");
  setTime(deadline - 1);
  await tick();
  assert.equal(live.capture.finding.state, "warning");
  assert.equal(session.findingExpires, deadline);
  setTime(deadline);
  await tick();
  assert.equal(live.capture.finding, null);
  const oldExpiry = { type: "CLEAR", id: session.id, generation: live.capture.generation,
    revision: live.capture.revision, finding: null, waiting: false };

  // A previous expiry or delayed old verdict cannot erase or revive a finding.
  setTime(30000);
  await observe("match");
  await live.fromRecorder(oldExpiry);
  assert.equal(live.capture.finding.state, "match");
  await observe("warning", 1000);
  assert.equal(live.capture.finding.state, "match");
  await speak(true);
  setTime(51000);
  await tick();
  assert.equal(live.capture.finding.state, "match");
  await live.seek();
  assert.equal(live.capture.finding, null);
  await speak(false);
  assert.equal(live.capture.finding, null);
  assert.equal(session.findingExpires, 0);
});

test("a warning survives its deadline during read-aloud and expires eight seconds after speech ends", async () => {
  const live = createLiveCapture();
  const { session, observe, tick, speak, setTime } = live;
  await observe("warning");
  const deadline = session.findingExpires;
  setTime(deadline - 1000);
  await speak(true);
  const revision = live.capture.revision;
  setTime(deadline);
  await tick();
  assert.equal(live.capture.finding?.state, "warning");
  assert.equal(live.capture.revision, revision);

  const finished = deadline + 6000;
  setTime(finished);
  await speak(true); // The recorder's reply must also retain the overdue warning.
  assert.equal(live.capture.finding?.state, "warning");
  await speak(false);
  assert.equal(session.findingExpires, finished + 8000);
  assert.equal(live.capture.finding?.state, "warning");
  setTime(finished + 7999);
  await speak(false);
  assert.equal(session.findingExpires, finished + 8000);
  await tick();
  assert.equal(live.capture.finding?.state, "warning");
  setTime(finished + 8000);
  await tick();
  assert.equal(live.capture.finding, null);
  assert.equal(session.findingExpires, 0);
});

test("read-aloud messages between ticks cannot revive an expired warning or renew an expired grace period", async () => {
  const live = createLiveCapture();
  const { session, observe, speak, setTime } = live;
  await observe("warning");
  setTime(session.findingExpires);
  await speak(true);
  assert.equal(live.capture.finding, null);
  await speak(false);
  assert.equal(session.findingExpires, 0);

  await observe("warning");
  await speak(true);
  setTime(session.findingExpires);
  await speak(false);
  assert.equal(live.capture.finding?.state, "warning");
  setTime(session.findingExpires);
  await speak(false);
  assert.equal(live.capture.finding, null);
  assert.equal(session.findingExpires, 0);
});
