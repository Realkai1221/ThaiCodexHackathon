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

test("capture passes the tab audio to the output and releases both tracks when it ends", async () => {
  const stopped = [];
  const ended = new Map();
  const track = kind => ({
    addEventListener: (event, listener) => ended.set(kind, listener),
    stop: () => stopped.push(kind)
  });
  const audio = track("audio");
  const video = track("video");
  const capture = {
    getTracks: () => [audio, video],
    getAudioTracks: () => [audio],
    getVideoTracks: () => [video]
  };
  const preview = { play: async () => {} };
  const messages = [];
  const context = loadRecorder({
    getElementById: () => preview,
    createElement: () => ({ getContext: () => ({}) })
  }, { sendMessage: async message => messages.push(message) });
  const destination = {};
  let resumed = false;
  let closed = false;
  context.AudioContext = class {
    destination = destination;
    createMediaStreamSource(stream) {
      assert.deepEqual(stream.tracks, [audio]);
      return { connect: output => assert.equal(output, destination) };
    }
    async resume() { resumed = true; }
    async close() { closed = true; }
  };
  context.MediaStream = class {
    constructor(tracks) { this.tracks = tracks; }
  };
  context.navigator = { mediaDevices: { getUserMedia: async constraints => {
    assert.equal(constraints.audio.mandatory.chromeMediaSourceId, "selected-tab");
    assert.equal(constraints.video.mandatory.chromeMediaSource, "tab");
    return capture;
  } } };

  const result = await context.begin({ id: "session", streamId: "selected-tab" });
  assert.equal(result.ok, true);
  assert.equal(resumed, true);
  assert.deepEqual(preview.srcObject.tracks, [video]);
  ended.get("audio")();
  assert.deepEqual(stopped, ["audio", "video"]);
  assert.equal(closed, true);
  assert.equal(preview.srcObject, null);
  assert.equal(messages.at(-1).type, "CAPTURE_ERROR");
});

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

test("a frame awaiting layout is discarded after the viewer seeks", async () => {
  let sendLayout;
  const context = loadRecorder({
    getElementById: () => ({ videoWidth: 320, videoHeight: 180, readyState: 4 }),
    createElement: () => ({ getContext: () => ({ drawImage: () => assert.fail("Stale frame") }) })
  }, { sendMessage: () => new Promise(resolve => { sendLayout = resolve; }) });
  const session = { id: "test", generation: 0, recorders: new Set() };
  const frame = context.drawFrame(session);
  context.reset(session);
  sendLayout({ viewport: { width: 320, height: 180 } });
  assert.equal(await frame, false);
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
  assert.deepEqual(findings, []);

  const fresh = context.analyze(session, window());
  completeRequest(warning);
  await fresh;
  assert.deepEqual(findings, ["FINDING"]);
});
