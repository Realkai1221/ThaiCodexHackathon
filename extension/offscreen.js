"use strict";

const API = "http://127.0.0.1:8765/analyze";
const WINDOW_MS = 6500;
const EDITED_SPEECH_WINDOW_MS = 10500;
const STRIDE_MS = 4000;
const SAMPLE_MS = 300;
const MAX_RESULT_AGE_MS = 20000;
const READ_ALOUD_GRACE_MS = 8000;
const RECENT_SPOKEN_MS = 10000;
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

function isUnverifiedSpokenClaim(finding) {
  return finding.state === "unknown" && finding.scope === "live-product" && finding.healthClaimHeard === true;
}

function keepCurrentFinding(current, incoming) {
  if (!current || incoming.state === "warning") return false;
  if (current.state === "warning") return true;
  if (incoming.state === "unknown") {
    return !isUnverifiedSpokenClaim(incoming) && (current.state === "match" || isUnverifiedSpokenClaim(current));
  }
  // An unsolicited label check cannot answer the benefit the seller claimed.
  return isUnverifiedSpokenClaim(current) && incoming.state === "match" &&
    (incoming.scope === "printed-label" || !incoming.transcript?.trim());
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
  s.printRequest?.abort();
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

function reset(s, keepScene = false, cameraCut = false) {
  s.generation += 1;
  if (!keepScene) {
    s.finding = null;
    s.findingExpires = 0;
    s.busy = false;
    s.previousFrame = null;
  }
  s.pending = null;
  if (!cameraCut || !s.checkingMixedSpeech) s.request?.abort();
  s.printRequest?.abort();
  s.firstPrintFrame = null;
  if (!cameraCut) {
    s.audioEpoch = (s.audioEpoch || 0) + 1;
    for (const recorder of s.recorders) if (recorder.state !== "inactive") recorder.stop();
    s.nextWindow = 0;
  }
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
  const videoRegion = rect(layout.videoRect, viewport.width, viewport.height);
  s.hasVisibleVideo = Boolean(videoRegion);
  const region = videoRegion || { x: 0, y: 0, width: viewport.width, height: viewport.height };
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
    s.layoutSettlesAt = now + 1300;
    await notify(s, "FINDING", nextFindingState(s));
  }
  if (now < s.layoutSettlesAt) return false;
  const scale = Math.min(1, 1920 / Math.max(region.width, region.height));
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
  // A cut can change the product on screen in the middle of a continuous sentence.
  // Invalidate visual identity immediately but let that sentence finish recording.
  reset(s, false, true);
  await notify(s, "CLEAR", nextFindingState(s));
  return false;
}

async function analyze(s, item) {
  const controller = new AbortController();
  s.request = controller;
  s.checkingMixedSpeech = Boolean(item.mixedScene);
  const timeout = setTimeout(() => controller.abort("timeout"), 45000);
  try {
    const data = new FormData();
    data.append("audio", item.audio, "segment.webm");
    data.append("startFrame", item.startFrame, "label-start.jpg");
    data.append("frame", item.frame, "label.jpg");
    if (item.liveSources) data.append("liveSources", "true");
    if (item.mixedScene) data.append("mixedScene", "true");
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
    if (s.stopped || controller.signal.aborted) return;
    const sceneReady = await checkScene(s);
    if (s.stopped || controller.signal.aborted) return;
    const age = performance.now() - item.ended;
    // An edit may land while Whisper is finishing a sentence. A named quote can
    // briefly refer back to the continuous audio. A label, lot or dose cannot.
    const justHeard = item.mixedScene && finding.scope === "spoken-claim" && finding.state === "warning" &&
      s.generation > item.generation && s.audioEpoch === item.audioEpoch && age < RECENT_SPOKEN_MS && !s.finding;
    if ((sceneReady && item.generation === s.generation) || justHeard) {
      s.busy = false;
      expireFinding(s);
      const eligible = !item.mixedScene || finding.scope === "spoken-claim";
      if (eligible && finding.state !== "quiet" && !keepCurrentFinding(s.finding, finding) && age < MAX_RESULT_AGE_MS) {
        s.finding = finding;
        s.findingExpires = item.ended + (justHeard ? RECENT_SPOKEN_MS : MAX_RESULT_AGE_MS);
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
    s.checkingMixedSpeech = false;
    const pending = s.pending;
    s.pending = null;
    if (!s.stopped && pending?.generation === s.generation) void analyze(s, pending);
  }
}

function snapshot() {
  return new Promise(resolve => canvas.toBlob(resolve, "image/jpeg", 0.85));
}

async function checkPrintedPair(s, first, last, ended) {
  const generation = s.generation;
  const controller = new AbortController();
  s.printRequest = controller;
  const timeout = setTimeout(() => controller.abort(), 12000);
  try {
    const [startFrame, frame] = await Promise.all([first, last]);
    if (!startFrame || !frame || controller.signal.aborted) return;
    const data = new FormData();
    data.append("startFrame", startFrame, "start.jpg");
    data.append("frame", frame, "end.jpg");
    const response = await fetch(API + "/printed-claim", {
      method: "POST", body: data, signal: controller.signal, credentials: "omit", redirect: "error"
    });
    if (response.status === 429) return;
    if (!response.ok) throw new Error("Printed claim check returned HTTP " + response.status);
    const { finding } = await response.json();
    const warning = finding?.state === "warning" && finding.scope === "printed-claim";
    const match = finding?.state === "match" && finding.scope === "printed-label";
    if ((!warning && !match) || controller.signal.aborted) return;
    if (s.stopped || s.generation !== generation || !await checkScene(s) || s.generation !== generation || s.stopped) return;
    expireFinding(s);
    if (performance.now() - ended >= MAX_RESULT_AGE_MS || keepCurrentFinding(s.finding, finding)) return;
    s.finding = finding;
    s.findingExpires = ended + MAX_RESULT_AGE_MS;
    await notify(s, "FINDING", nextFindingState(s));
  } catch (error) {
    if (!s.stopped && !controller.signal.aborted) console.warn("Could not check the printed claim.", error.message);
  } finally {
    clearTimeout(timeout);
    if (s.printRequest === controller) s.printRequest = null;
  }
}

function samplePrintedClaim(s) {
  const now = performance.now();
  if (!s.hasVisibleVideo || s.speaking) { s.firstPrintFrame = null; return; }
  if (s.printRequest || s.finding?.state === "warning") return;
  const previous = s.firstPrintFrame;
  const latest = { time: now, frame: snapshot() };
  s.firstPrintFrame = latest;
  // The last submitted end frame becomes the next start, including after a
  // slow OCR reply. Seek and scene changes discard the anchor.
  if (!previous || now - previous.time > 3 * SAMPLE_MS) return;
  void checkPrintedPair(s, previous.frame, latest.frame, now);
}

function recordWindow(s) {
  const generation = s.generation;
  const audioEpoch = s.audioEpoch;
  const recorder = new MediaRecorder(s.audio, { mimeType: "audio/webm;codecs=opus", audioBitsPerSecond: 32000 });
  const sourceVideo = s.liveSources && s.hasVisibleVideo;
  const startingFrame = snapshot();
  s.recorders.add(recorder);
  const parts = [];
  recorder.ondataavailable = event => { if (event.data.size) parts.push(event.data); };
  recorder.onerror = () => fail(s, "Chrome could not record audio from this tab.");
  const stop = () => { if (recorder.state === "recording") recorder.stop(); };
  let end = setTimeout(() => {
    if (s.generation === generation) stop();
    else end = setTimeout(stop, EDITED_SPEECH_WINDOW_MS - WINDOW_MS);
  }, WINDOW_MS);
  recorder.onstop = async () => {
    clearTimeout(end);
    s.recorders.delete(recorder);
    if (s.stopped || s.audioEpoch !== audioEpoch || !parts.length) return;
    try {
      const ended = performance.now();
      if (!await checkScene(s) || s.audioEpoch !== audioEpoch || s.stopped) return;
      const endGeneration = s.generation;
      const [startFrame, frame] = await Promise.all([startingFrame, snapshot()]);
      if (!startFrame || !frame || s.stopped || endGeneration !== s.generation || ended <= s.lastSubmittedEnd) return;
      const audio = new Blob(parts, { type: recorder.mimeType });
      const item = { audio, startFrame, frame, audioEpoch, liveSources: sourceVideo && s.hasVisibleVideo, generation: endGeneration, mixedScene: generation !== endGeneration, ended };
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
      if (s.printedClaims) samplePrintedClaim(s);
      if (!s.stopped && performance.now() >= s.nextWindow && s.recorders.size < 3) {
        recordWindow(s);
        s.nextWindow = performance.now() + STRIDE_MS;
      }
    }
  } catch (error) { fail(s, error.message); }
  if (!s.stopped) s.tick = setTimeout(() => tick(s), SAMPLE_MS);
}

async function begin({ id, streamId, printedClaims, liveSources }) {
  release(current);
  const s = { id, generation: 0, stopped: false, recorders: new Set(), nextWindow: 0,
    lastSubmittedEnd: -1, pending: null, request: null, printedClaims, liveSources };
  current = s;
  try {
    const mandatory = { chromeMediaSource: "tab", chromeMediaSourceId: streamId };
    // Chrome's default tab frames can shrink small packaging and Thai diacritics
    // below OCR resolution even when the user can read them in the player.
    const constraints = { audio: { mandatory }, video: { mandatory: {
      ...mandatory, minWidth: 1280, maxWidth: 1920, minHeight: 720, maxHeight: 1200
    } } };
    try {
      s.media = await navigator.mediaDevices.getUserMedia(constraints);
    } catch (error) {
      if (error.name !== "OverconstrainedError") throw error;
      s.media = await navigator.mediaDevices.getUserMedia({ audio: { mandatory }, video: { mandatory } });
    }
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
