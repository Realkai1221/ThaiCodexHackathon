"use strict";

const API = "http://127.0.0.1:8765";
const AGENT = "http://127.0.0.1:8767/api/agent/investigate";
const offscreenUrl = chrome.runtime.getURL("offscreen.html");
const popupUrl = chrome.runtime.getURL("popup.html");
const idle = { active: false, tabId: null, tabTitle: "", status: "idle", message: "", finding: null };
let commands = Promise.resolve();

function serialize(fn) {
  const next = commands.then(fn);
  commands = next.catch(() => {});
  return next;
}

async function state() {
  return (await chrome.storage.session.get("capture")).capture || idle;
}

async function publish(next, target = next.tabId) {
  await chrome.storage.session.set({ capture: next });
  await Promise.all([
    chrome.runtime.sendMessage({ type: "STATE_CHANGED", state: next }).catch(() => {}),
    Number.isInteger(target) && chrome.tabs.sendMessage(target, { type: "SHOW_STATE", state: next }).catch(() => {}),
    chrome.action.setBadgeText({ text: next.active ? "ON" : "" })
  ]);
  return next;
}

async function hasRecorder() {
  const contexts = await chrome.runtime.getContexts({ contextTypes: ["OFFSCREEN_DOCUMENT"], documentUrls: [offscreenUrl] });
  return contexts.length > 0;
}

function recorder(type, data = {}) {
  return chrome.runtime.sendMessage({ target: "recorder", type, ...data });
}

async function finish(current, error) {
  // Closing the document releases the tracks, aborts inference and drops buffered media.
  if (await hasRecorder()) await chrome.offscreen.closeDocument();
  const cleared = error ? { ...idle, tabId: current.tabId, status: "error", message: error } : idle;
  return publish(cleared, current.tabId);
}

async function start(tabId) {
  const previous = await state();
  if (previous.active) {
    if (previous.tabId === tabId && await hasRecorder()) return previous;
    await finish(previous);
  }
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  if (!tab || tab.id !== tabId || !/^https?:\/\//i.test(tab.url || "")) {
    throw new Error("Open the stream in an HTTP or HTTPS tab and start the checker from its toolbar.");
  }
  const session = { ...idle, id: crypto.randomUUID(), tabId, tabTitle: tab.title || "", active: true, status: "starting" };
  try {
    await publish(session);
    let health;
    try {
      const response = await fetch(API + "/health", { signal: AbortSignal.timeout(3500), cache: "no-store", redirect: "error" });
      health = await response.json();
      if (!response.ok || health.status !== "ready") throw Error();
    } catch {
      throw new Error("The local analyzer is unavailable or still loading. Start the analyzer, wait until it is ready, and try again.");
    }
    const [document] = await chrome.scripting.executeScript({ target: { tabId }, files: ["copy.js", "overlay.js"] });
    session.documentId = document.documentId;
    await chrome.storage.session.set({ capture: session });
    if (!await hasRecorder()) {
      await chrome.offscreen.createDocument({ url: "offscreen.html", reasons: ["USER_MEDIA"], justification: "Read the selected tab’s audio and video while the shopper enables monitoring." });
    }
    const streamId = await chrome.tabCapture.getMediaStreamId({ targetTabId: tabId });
    let timer;
    const deadline = new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error("Timed out starting capture. Play the stream and try again.")), 10000);
    });
    const response = await Promise.race([recorder("BEGIN", { id: session.id, streamId, printedClaims: health.printedClaims === true,
      liveSources: health.liveSources === true }), deadline])
      .finally(() => clearTimeout(timer));
    if (!response?.ok) throw new Error(response?.error || "Chrome could not start recording this tab.");
    return publish({ ...session, status: "monitoring", message: "Listening to the selected tab." });
  } catch (err) {
    return finish(session, err.message || "Capture failed. Reopen the streaming tab and try again.");
  }
}

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (sender.id !== chrome.runtime.id || !message || message.target === "recorder") return;
  const popup = sender.url === popupUrl;
  const recording = sender.url === offscreenUrl;
  const tabId = sender.tab?.id;
  let result;
  if (message.type === "GET_STATE" && popup) {
    result = serialize(async () => {
      const current = await state();
      return current.active && !await hasRecorder() ? finish(current) : current;
    });
  } else if (message.type === "INVESTIGATE" && popup && Number.isInteger(message.tabId)) {
    result = investigate(message.tabId, message.windowId);
  } else if (message.type === "START" && popup) {
    result = serialize(() => start(message.tabId));
  } else if (message.type === "STOP" && (popup || Number.isInteger(tabId))) {
    result = serialize(async () => {
      const current = await state();
      return popup || tabId === current.tabId ? finish(current) : undefined;
    });
  } else if (message.type === "GET_LAYOUT" && recording) {
    result = state().then(current => current.active && current.id === message.id
      ? chrome.tabs.sendMessage(current.tabId, { type: "CAPTURE_LAYOUT" }, { documentId: current.documentId }).catch(() => null) : null);
  } else if (message.type === "READ_ALOUD" && Number.isInteger(tabId)) {
    result = serialize(async () => {
      const current = await state();
      if (!current.active || current.tabId !== tabId || sender.documentId !== current.documentId) return { ok: false };
      const change = await recorder("SPEAKING", { id: current.id, active: message.active === true });
      if (!change) return { ok: false };
      await publish({ ...current, ...change });
      return { ok: true };
    });
  } else if (message.type === "RESET_SEGMENT" && Number.isInteger(tabId)) {
    result = serialize(async () => {
      const current = await state();
      if (!current.active || tabId !== current.tabId || sender.documentId !== current.documentId) return;
      const reset = await recorder("RESET", { id: current.id }).catch(() => null);
      return publish({ ...current, finding: null, waiting: false, ...reset });
    });
  } else if (recording && ["FINDING", "CLEAR", "BUSY", "CAPTURE_ERROR"].includes(message.type)) {
    result = serialize(async () => {
      const current = await state();
      if (!current.active || current.id !== message.id) return;
      if (message.type === "CAPTURE_ERROR") return finish(current, message.error);
      const { generation, revision, finding, waiting } = message;
      if (generation < (current.generation || 0) || revision <= (current.revision || 0)) return;
      return publish({ ...current, generation, revision, finding, waiting });
    });
  } else return;
  result.then(value => reply(value ?? null), err => reply({ error: err.message }));
  return true;
});

// AI investigation: a screenshot of the tab plus the last words the live checker
// heard go to the local agent (analyzer/agent_api.py), which uses OpenAI. The
// result is stored so the popup can close and reopen while the agent works.
async function investigate(tabId, windowId) {
  const started = { status: "running", tabId, startedAt: Date.now() };
  await chrome.storage.session.set({ investigation: started });
  let outcome;
  try {
    const image = await chrome.tabs.captureVisibleTab(windowId, { format: "jpeg", quality: 85 });
    const current = await state();
    const heard = current.active && current.tabId === tabId ? current.finding : null;
    const response = await fetch(AGENT, {
      method: "POST", headers: { "Content-Type": "application/json" }, cache: "no-store", redirect: "error",
      body: JSON.stringify({ image, transcript: heard?.transcript || "", label: "" }),
      signal: AbortSignal.timeout(90000)
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.detail || "The agent returned HTTP " + response.status + ".");
    outcome = { status: "done", tabId, result: data };
  } catch (err) {
    const offline = err instanceof TypeError;
    outcome = { status: "error", tabId, error: offline ? "Start the AI agent first: python3 -m analyzer.agent_api" : String(err.message || err) };
  }
  const latest = (await chrome.storage.session.get("investigation")).investigation;
  if (latest?.startedAt === started.startedAt) await chrome.storage.session.set({ investigation: { ...outcome, startedAt: started.startedAt } });
  return outcome;
}

function stopTab(tabId) {
  serialize(async () => {
    const current = await state();
    if (current.active && current.tabId === tabId) await finish(current);
  }).catch(() => {});
}

chrome.tabs.onRemoved.addListener(stopTab);
chrome.tabs.onUpdated.addListener((tabId, change) => {
  if (change.status === "loading" || change.url) stopTab(tabId);
});

chrome.commands.onCommand.addListener(command => {
  if (command !== "focus-sign" && command !== "stop-monitoring") return;
  serialize(async () => {
    const current = await state();
    if (!current.active) return;
    if (command === "stop-monitoring") return finish(current);
    const tab = await chrome.tabs.update(current.tabId, { active: true });
    await chrome.windows.update(tab.windowId, { focused: true });
    await chrome.tabs.sendMessage(current.tabId, { type: "FOCUS_SIGN" }, { documentId: current.documentId });
  }).catch(() => {}); // A tab may close or navigate while Chrome dispatches the shortcut.
});
