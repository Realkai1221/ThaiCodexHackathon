"use strict";

const API = "http://127.0.0.1:8765/analyze";
const WINDOW_MS = 6500;
const STRIDE_MS = 4000;
const SAMPLE_MS = 650;
const MAX_RESULT_AGE_MS = 20000;
const READ_ALOUD_GRACE_MS = 8000;
const video = document.getElementById("preview");
const canvas = document.createElement("canvas");
const context = canvas.getContext("2d", { alpha: false });
const thumbnail = document.createElement("canvas");
thumbnail.width = 64;
thumbnail.height = 36;
const thumb = thumbnail.getContext("2d", { willReadFrequently: true });
let current;

function notify(s, type, extra = {}) {
  return chrome.runtime.sendMessage({ type, id: s.id, generation: s.generation, ...extra }).catch(() => {});
}

function expireFinding(s, now = performance.now()) {
  if (s.speaking || !s.findingExpires || now < s.findingExpires) return false;
  s.finding = null;
  s.findingExpires = 0;
  return true;
}

// The recorder owns the evidence deadline. Every update, including a reply to
// the read-aloud controls, describes the same current finding.
function nextFindingState(s) {
  expireFinding(s);
  s.revision = (s.revision || 0) + 1;
  return { generation: s.generation, revision: s.revision, finding: s.finding || null,
    waiting: Boolean(s.busy && !s.finding) };
}

function release(s) {
  if (!s || s.stopped) return;
  s.stopped = true;
  clearTimeout(s.tick);
  s.request?.abort();
  for (const recorder of s.recorders) if (recorder.state !== "inactive") recorder.stop();
  s.media?.getTracks().forEach(track => track.stop());
  s.output?.close().catch(() => {});
  video.srcObject = null;
  s.pending = null;
}

function fail(s, message) {
  if (s.stopped) return;
  release(s);
  void notify(s, "CAPTURE_ERROR", { error: message });
}

function reset(s, keepScene = false) {
  s.generation += 1;
  if (!keepScene) {
    s.finding = null;
    s.findingExpires = 0;
    s.busy = false;
    s.previousFrame = null;
  }
  s.pending = null;
  s.request?.abort();
  for (const recorder of s.recorders) if (recorder.state !== "inactive") recorder.stop();
  s.nextWindow = 0;
}

function rect(input, w, h) {
  if (!input || ![input.x, input.y, input.width, input.height].every(Number.isFinite)) return null;
  const x = Math.max(0, Math.min(w, input.x * w));
  const y = Math.max(0, Math.min(h, input.y * h));
  const width = Math.min(w, (input.x + input.width) * w) - x;
  const height = Math.min(h, (input.y + input.height) * h) - y;
  return width > 1 && height > 1 ? { x, y, width, height } : null;
}

// Chrome fits the CSS viewport inside its capture buffer when their aspect ratios differ.
function viewportInFrame(viewport, w, h) {
  if (!viewport || ![viewport.width, viewport.height].every(n => Number.isFinite(n) && n > 0)) return null;
  const fit = Math.min(w / viewport.width, h / viewport.height);
  const width = viewport.width * fit;
  const height = viewport.height * fit;
  return { x: (w - width) / 2, y: (h - height) / 2, width, height };
}

async function drawFrame(s) {
  if (!video.videoWidth || video.readyState < 2) return false;
  const layout = await chrome.runtime.sendMessage({ type: "GET_LAYOUT", id: s.id });
  if (!layout || s.stopped) return false;
  const w = video.videoWidth;
  const h = video.videoHeight;
  const viewport = viewportInFrame(layout.viewport, w, h);
  if (!viewport) return false;
  const region = rect(layout.videoRect, viewport.width, viewport.height) ||
    { x: 0, y: 0, width: viewport.width, height: viewport.height };
  const now = performance.now();
  // DOM coordinates may switch to the new zoom before Chrome delivers a frame
  // from the new compositor layout. Those pictures cannot establish a product cut.
  const geometry = [layout.viewport.width, layout.viewport.height, w, h];
  const previous = s.captureGeometry;
  s.captureGeometry = geometry;
  if (previous && geometry.some((dimension, i) => dimension !== previous[i])) {
    reset(s, true);
    s.previousFrame = null;
    s.previousMask = null;
    s.overlayHistory = [];
    s.layoutSettlesAt = now + 2 * SAMPLE_MS;
    await notify(s, "FINDING", nextFindingState(s));
  }
  if (now < s.layoutSettlesAt) return false;
  const scale = Math.min(1, 1280 / Math.max(region.width, region.height));
  const width = Math.max(1, Math.round(region.width * scale));
  const height = Math.max(1, Math.round(region.height * scale));
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  context.drawImage(video, viewport.x + region.x, viewport.y + region.y, region.width, region.height, 0, 0, width, height);
  // The captured video can trail a DOM resize or drawer close by a few frames.
  // Mask both the current overlay and its recently reported footprint.
  s.overlayHistory = (s.overlayHistory || []).filter(entry => now - entry.time < 1400);
  if (layout.overlayRect) s.overlayHistory.push({ time: now, bounds: layout.overlayRect });
  const boxes = s.overlayHistory.map(entry => rect(entry.bounds, viewport.width, viewport.height)).filter(Boolean);
  s.frameMask = null;
  if (boxes.length) {
    // Exclude the assistant's text so its evidence cannot become a new product label.
    context.fillStyle = "#202020";
    const left = (Math.min(...boxes.map(b => b.x)) - region.x) * scale - 3;
    const top = (Math.min(...boxes.map(b => b.y)) - region.y) * scale - 3;
    const right = (Math.max(...boxes.map(b => b.x + b.width)) - region.x) * scale + 3;
    const bottom = (Math.max(...boxes.map(b => b.y + b.height)) - region.y) * scale + 3;
    const maskWidth = right - left;
    const maskHeight = bottom - top;
    context.fillRect(left, top, maskWidth, maskHeight);
    s.frameMask = {
      left: Math.floor(left / width * thumbnail.width) - 1, right: Math.ceil((left + maskWidth) / width * thumbnail.width) + 1,
      top: Math.floor(top / height * thumbnail.height) - 1, bottom: Math.ceil((top + maskHeight) / height * thumbnail.height) + 1
    };
  }
  return true;
}

function sceneChanged(s) {
  thumb.drawImage(canvas, 0, 0, thumbnail.width, thumbnail.height);
  const now = thumb.getImageData(0, 0, thumbnail.width, thumbnail.height).data;
  let difference = 0;
  let compared = 0;
  let moving = 0;
  let highContrast = 0;
  if (s.previousFrame) {
    for (let i = 0; i < now.length; i += 4) {
      const pixel = i / 4;
      const x = pixel % thumbnail.width, y = Math.floor(pixel / thumbnail.width);
      const covered = m => m && x >= m.left && x <= m.right && y >= m.top && y <= m.bottom;
      if (covered(s.frameMask) || covered(s.previousMask)) continue;
      const delta = (Math.abs(now[i] - s.previousFrame[i]) + Math.abs(now[i + 1] - s.previousFrame[i + 1]) +
        Math.abs(now[i + 2] - s.previousFrame[i + 2])) / 3;
      difference += delta;
      if (delta > 7) moving++;
      if (delta > 22) highContrast++;
      compared++;
    }
  }
  s.previousFrame = now;
  s.previousMask = s.frameMask;
  const time = performance.now();
  // A product card can change only its label, leaving most of a static frame identical.
  // Require a previously still scene so a moving presenter does not repeatedly reset speech.
  const labelCut = compared > 0 && time - s.steadySince >= 1200 &&
    moving / compared <= 0.25 && highContrast / compared >= 0.016;
  if (!compared || moving / compared > 0.005) s.steadySince = time;
  return labelCut || (compared > 0 && difference / compared > 42);
}

async function checkScene(s) {
  if (!await drawFrame(s)) return false;
  if (!sceneChanged(s)) return true;
  reset(s);
  await notify(s, "CLEAR", nextFindingState(s));
  return false;
}

async function analyze(s, item) {
  const controller = new AbortController();
  s.request = controller;
  const timeout = setTimeout(() => controller.abort("timeout"), 45000);
  try {
    const data = new FormData();
    data.append("audio", item.audio, "segment.webm");
    data.append("startFrame", item.startFrame, "label-start.jpg");
    data.append("frame", item.frame, "label.jpg");
    const response = await fetch(API, {
      method: "POST", body: data, signal: controller.signal, credentials: "omit", redirect: "error"
    });
    // A request aborted at a scene change can still be finishing on the local processor.
    if (response.status === 429) {
      if (!s.stopped && item.generation === s.generation && !controller.signal.aborted) {
        s.busy = true;
        await notify(s, "BUSY", nextFindingState(s));
      }
      return;
    }
    if (!response.ok) throw new Error("The local analyzer returned HTTP " + response.status + ".");
    const finding = await response.json();
    if (!["quiet", "unknown", "match", "warning"].includes(finding.state)) throw new Error("The analyzer returned an unreadable finding.");
    if (!s.stopped && item.generation === s.generation && !controller.signal.aborted &&
        await checkScene(s) && !s.stopped && item.generation === s.generation) {
      s.busy = false;
      if (finding.state !== "quiet" && performance.now() - item.ended < MAX_RESULT_AGE_MS) {
        s.finding = finding;
        s.findingExpires = item.ended + MAX_RESULT_AGE_MS;
      }
      await notify(s, "FINDING", nextFindingState(s));
    }
  } catch (error) {
    if (!s.stopped && s.generation === item.generation && (!controller.signal.aborted || controller.signal.reason === "timeout")) {
      fail(s, "Analysis stopped. Check the local analyzer and restart monitoring. " + error.message);
    }
  } finally {
    clearTimeout(timeout);
    s.request = null;
    const pending = s.pending;
    s.pending = null;
    if (!s.stopped && pending?.generation === s.generation) void analyze(s, pending);
  }
}

function snapshot() {
  return new Promise(resolve => canvas.toBlob(resolve, "image/jpeg", 0.85));
}

function recordWindow(s) {
  const generation = s.generation;
  const recorder = new MediaRecorder(s.audio, { mimeType: "audio/webm;codecs=opus", audioBitsPerSecond: 32000 });
  const startingFrame = snapshot();
  s.recorders.add(recorder);
  const parts = [];
  recorder.ondataavailable = event => { if (event.data.size) parts.push(event.data); };
  recorder.onerror = () => fail(s, "Chrome could not record audio from this tab.");
  const end = setTimeout(() => { if (recorder.state === "recording") recorder.stop(); }, WINDOW_MS);
  recorder.onstop = async () => {
    clearTimeout(end);
    s.recorders.delete(recorder);
    if (s.stopped || s.generation !== generation || !parts.length) return;
    try {
      const ended = performance.now();
      if (!await checkScene(s) || generation !== s.generation || s.stopped) return;
      const [startFrame, frame] = await Promise.all([startingFrame, snapshot()]);
      if (!startFrame || !frame || s.stopped || generation !== s.generation || ended <= s.lastSubmittedEnd) return;
      const audio = new Blob(parts, { type: recorder.mimeType });
      const item = { audio, startFrame, frame, generation, ended };
      s.lastSubmittedEnd = ended;
      if (s.request) s.pending = item;
      else void analyze(s, item);
    } catch (error) { fail(s, error.message); }
  };
  recorder.start(); // Each window gets its own WebM initialization header.
}

async function tick(s) {
  if (s.stopped) return;
  try {
    if (expireFinding(s)) {
      await notify(s, "CLEAR", nextFindingState(s));
    }
    // A product can switch while the assistant reads a finding aloud.
    if (await checkScene(s) && !s.speaking) {
      if (!s.stopped && performance.now() >= s.nextWindow && s.recorders.size < 2) {
        recordWindow(s);
        s.nextWindow = performance.now() + STRIDE_MS;
      }
    }
  } catch (error) { fail(s, error.message); }
  if (!s.stopped) s.tick = setTimeout(() => tick(s), SAMPLE_MS);
}

async function begin({ id, streamId }) {
  release(current);
  const s = { id, generation: 0, stopped: false, recorders: new Set(), nextWindow: 0,
    lastSubmittedEnd: -1, pending: null, request: null };
  current = s;
  try {
    const mandatory = { chromeMediaSource: "tab", chromeMediaSourceId: streamId };
    s.media = await navigator.mediaDevices.getUserMedia({ audio: { mandatory }, video: { mandatory } });
    s.media.getTracks().forEach(track => track.addEventListener("ended", () => fail(s, "The tab stopped sharing its stream.")));
    s.audio = new MediaStream(s.media.getAudioTracks());
    s.output = new AudioContext();
    s.output.createMediaStreamSource(s.audio).connect(s.output.destination);
    await s.output.resume();
    video.srcObject = new MediaStream(s.media.getVideoTracks());
    await video.play();
    void tick(s);
    return { ok: true };
  } catch (error) {
    release(s);
    return { error: error.message };
  }
}

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (sender.id !== chrome.runtime.id || message?.target !== "recorder") return;
  if (message.type === "BEGIN") {
    begin(message).then(reply, error => reply({ error: error.message }));
    return true;
  }
  if (message.type === "RESET" && current && message.id === current.id) {
    reset(current);
    reply(nextFindingState(current));
  }
  if (message.type === "SPEAKING" && current && message.id === current.id) {
    const now = performance.now();
    if (message.active) {
      // A late Listen click cannot revive a sign that was already due to clear.
      expireFinding(current, now);
    } else if (current.speaking && current.findingExpires && now >= current.findingExpires) {
      current.findingExpires = now + READ_ALOUD_GRACE_MS;
    }
    current.speaking = message.active;
    reset(current, true);
    reply(nextFindingState(current));
  }
});
