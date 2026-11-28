"use strict";

const API = "http://127.0.0.1:8765";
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

async function analyzeText(payload) {
  let response;
  try {
    response = await fetch(API + "/analyze/text", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(20000),
      cache: "no-store",
      credentials: "omit",
      redirect: "error"
    });
  } catch (error) {
    return { error: error.name === "TimeoutError" ? "timeout" : "unavailable" };
  }
  const result = await response.json().catch(() => null);
  if (!response.ok) {
    return { error: response.status, detail: typeof result?.detail === "string" ? result.detail : "" };
  }
  return { finding: result };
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
    const [document] = await chrome.scripting.executeScript({ target: { tabId }, files: ["overlay.js"] });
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
    const response = await Promise.race([recorder("BEGIN", { id: session.id, streamId }), deadline])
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
  } else if (message.type === "START" && popup) {
    result = serialize(() => start(message.tabId));
  } else if (message.type === "ANALYZE_TEXT" && popup) {
    result = analyzeText(message.payload);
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
      const updated = { ...current, generation: change.generation, finding: message.active ? current.finding : null };
      await publish(updated);
      return { ok: true };
    });
  } else if (message.type === "RESET_SEGMENT" && Number.isInteger(tabId)) {
    result = serialize(async () => {
      const current = await state();
      if (!current.active || tabId !== current.tabId || sender.documentId !== current.documentId) return;
      const reset = await recorder("RESET", { id: current.id }).catch(() => null);
      return publish({ ...current, generation: reset?.generation ?? current.generation, finding: null });
    });
  } else if (recording && ["FINDING", "CLEAR", "CAPTURE_ERROR"].includes(message.type)) {
    result = serialize(async () => {
      const current = await state();
      if (!current.active || current.id !== message.id) return;
      if (message.type === "CAPTURE_ERROR") return finish(current, message.error);
      if (message.generation < (current.generation || 0)) return;
      const finding = message.type === "FINDING" && message.finding?.state !== "quiet" ? message.finding : null;
      return publish({ ...current, generation: message.generation, finding });
    });
  } else return;
  result.then(value => reply(value ?? null), err => reply({ error: err.message }));
  return true;
});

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
