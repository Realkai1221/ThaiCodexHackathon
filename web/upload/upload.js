"use strict";
const form = document.getElementById("upload-form");
const input = document.getElementById("video-file");
const video = document.getElementById("preview");
const emptyPreview = document.getElementById("empty-preview");
const check = document.getElementById("check");
const status = document.getElementById("status");
const error = document.getElementById("error");
const results = document.getElementById("results");
const resultsTitle = document.getElementById("results-title");
const findingsList = document.getElementById("findings");
const noFindings = document.getElementById("no-findings");
const currentClip = document.getElementById("current-clip");
const recordedAds = ["planty-ad", "sara-ad"];
const samples = ["sidegra", "allergin", "planty", "sara", "covered", ...recordedAds];
const language = window.clipLanguage;
const copy = () => window.uploadMessages[language.get()];
let selected;
let selectedSample;
let selectionChanged = false;
let reportOnScreen;
let statusMessage;
let errorMessage;
let previewUrl;
let request;
let sampleLoad;
let checkWhenReady = false;
let playUntil;

function renderMessages() {
  const messages = copy();
  const statusValue = messages[statusMessage?.key];
  status.textContent = typeof statusValue === "function" ? statusValue(statusMessage.params) : statusValue || "";
  error.textContent = errorMessage ? [errorMessage.range, messages[errorMessage.key]].filter(Boolean).join(" · ") : "";
  error.hidden = !errorMessage;
}

function setStatus(key, params) {
  statusMessage = key ? { key, params } : null;
  renderMessages();
}

function showError(key, range) {
  errorMessage = key ? { key, range } : null;
  renderMessages();
}

function updateSelection() {
  for (const id of ["allergin", "sidegra", ...recordedAds]) {
    document.getElementById("source-" + id).hidden = selectedSample !== id;
  }
  const name = recordedAds.includes(selectedSample) ? selectedSample + "-name" : "sample-" + selectedSample;
  currentClip.textContent = selectedSample ? document.getElementById(name).textContent : selected?.name || "";
}

function clearFindings() {
  reportOnScreen = undefined;
  window.clipNarration?.stop();
  results.hidden = true;
  findingsList.replaceChildren();
}

function resetSelection() {
  selectionChanged = true;
  sampleLoad?.abort();
  sampleLoad = undefined;
  request?.abort();
  request = undefined;
  selected = undefined;
  selectedSample = undefined;
  checkWhenReady = false;
  input.required = true;
  updateSelection();
  for (const id of samples) {
    document.getElementById("sample-" + id).setAttribute("aria-pressed", "false");
  }
  playUntil = undefined;
  check.disabled = true;
  video.pause();
  video.removeAttribute("src");
  video.load();
  if (previewUrl) URL.revokeObjectURL(previewUrl);
  previewUrl = undefined;
  video.hidden = true;
  emptyPreview.hidden = false;
  setStatus();
  clearFindings();
  showError();
}

function previewFile(file, sampleId) {
  if (!file) return;
  if (file.type !== "video/mp4" && !/\.mp4$/i.test(file.name)) {
    showError("chooseMp4");
    return;
  }
  if (!file.size || file.size > 50 * 1024 * 1024) {
    showError("fileSize");
    return;
  }
  selected = file;
  checkWhenReady = Boolean(sampleId);
  input.required = !sampleId;
  selectedSample = sampleId;
  updateSelection();
  previewUrl = URL.createObjectURL(file);
  video.src = previewUrl;
  video.hidden = false;
  emptyPreview.hidden = true;
  setStatus("loadingPreview");
}

input.addEventListener("change", () => {
  resetSelection();
  previewFile(input.files[0]);
});

function samplePath(id) {
  return (recordedAds.includes(id) ? "./media/local/" : "./media/") + id + ".mp4";
}

async function openSample(id) {
  resetSelection();
  input.value = "";
  document.getElementById("sample-" + id).setAttribute("aria-pressed", "true");
  const load = new AbortController();
  sampleLoad = load;
  setStatus("loadingSample");
  try {
    const response = await fetch(samplePath(id), { signal: load.signal });
    if (!response.ok) throw new Error("Sample unavailable");
    const blob = await response.blob();
    if (sampleLoad !== load) return;
    previewFile(new File([blob], id + ".mp4", { type: "video/mp4" }), id);
  } catch {
    if (sampleLoad !== load) return;
    resetSelection();
    showError("sampleFailed");
  } finally {
    if (sampleLoad === load) sampleLoad = undefined;
  }
}

for (const id of samples) {
  document.getElementById("sample-" + id).addEventListener("click", () => openSample(id));
}

video.addEventListener("loadedmetadata", () => {
  if (!selected || request || (video.currentSrc && video.currentSrc !== previewUrl)) return;
  if (!Number.isFinite(video.duration) || video.duration <= 0 || video.duration > 60) {
    checkWhenReady = false;
    setStatus();
    showError("duration");
    return;
  }
  check.disabled = false;
  setStatus("ready");
  if (checkWhenReady) {
    checkWhenReady = false;
    return checkSelected();
  }
});

video.addEventListener("error", () => {
  if (!selected || !video.error) return;
  check.disabled = true;
  setStatus();
  showError("unplayable");
});

function timestamp(milliseconds) {
  const tenths = Math.round(milliseconds / 100);
  const minutes = String(Math.floor(tenths / 600)).padStart(2, "0");
  const withinMinute = (tenths % 600 / 10).toFixed(1).padStart(4, "0");
  return `${minutes}:${withinMinute}`;
}

function replay(start, end) {
  window.clipNarration?.stop();
  playUntil = Math.min(video.duration, end);
  video.currentTime = start;
  video.scrollIntoView({ block: "nearest" });
  video.play().catch(() => { setStatus("pressPlay"); });
}

video.addEventListener("play", () => window.clipNarration?.stop());
video.addEventListener("timeupdate", () => {
  if (playUntil === undefined || video.currentTime < playUntil) return;
  video.pause();
  playUntil = undefined;
});

function node(tag, text, lang) {
  const element = document.createElement(tag);
  element.textContent = text;
  if (lang) element.lang = lang;
  return element;
}

const dateFormats = Object.fromEntries(["th", "en"].map(locale => [
  locale, new Intl.DateTimeFormat(locale === "th" ? "th-TH" : "en-GB", {
    day: "numeric", month: "long", year: "numeric", timeZone: "UTC"
  })
]));

function sourceLink(source, state) {
  if (!source?.url) return null;
  let url;
  try { url = new URL(source.url); } catch { return null; }
  if (url.protocol !== "https:" || url.username || url.password || url.port) return null;
  const title = (language.get() === "th" ? source.titleTh : source.title) || copy().source;
  const date = new Date(source.date + "T00:00:00Z");
  const dateLabel = state === "match" ? copy().recordDate : copy().publishedDate;
  const parts = [title];
  if (Number.isFinite(date.getTime())) parts.push(dateLabel + " " + dateFormats[language.get()].format(date));
  const link = node("a", parts.join(" · ") + " ↗");
  link.href = url.href;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  return link;
}

function replayButton(startMs, endMs) {
  const range = `${timestamp(startMs)}–${timestamp(endMs)}`;
  const time = node("button", "▶ " + copy().replay + " · " + range);
  time.type = "button";
  time.className = "timestamp";
  time.setAttribute("aria-label", `${copy().replayLabel} ${range}`);
  time.addEventListener("click", () => replay(startMs / 1000, endMs / 1000));
  return time;
}

function appendReview(container, review, type, heading) {
  const th = language.get() === "th";
  const title = th ? review.titleTh : review.titleEn;
  const detail = th ? review.detailTh : review.detailEn;
  if (!title || !detail) return;
  container.append(node(heading, title), node("p", detail));
  const link = sourceLink(review.source, type);
  if (link) container.append(link);
}

function renderFindings({ report, complete }) {
  const locale = language.get();
  const messages = copy();
  findingsList.replaceChildren();
  const icons = { warning: "⚠", match: "✓", unknown: "?" };
  for (const finding of report.findings) {
    const { startMs, endMs, state } = finding;
    if (!Number.isInteger(startMs) || !Number.isInteger(endMs) || startMs < 0 || endMs <= startMs || !Object.hasOwn(icons, state)) continue;
    const card = node("li", "");
    card.className = "finding";
    card.dataset.state = state;
    const header = node("header", "");
    const range = `${timestamp(startMs)}–${timestamp(endMs)}`;
    const time = replayButton(startMs, endMs);
    const claimReview = finding.claimReview;
    if (claimReview) card.dataset.claimWarning = "true";
    const icon = node("span", claimReview ? icons.warning : icons[state]);
    icon.className = "finding-symbol";
    icon.setAttribute("aria-hidden", "true");
    const main = claimReview || finding;
    const title = locale === "th" ? main.titleTh : main.titleEn;
    header.append(time, icon, node("h3", title || messages.finding, locale));
    card.append(header);
    const detail = locale === "th" ? main.detailTh : main.detailEn;
    if (detail) card.append(node("p", detail, locale));
    let narration = detail;
    if (claimReview) {
      const link = sourceLink(claimReview.source, "warning");
      if (link) card.append(link);
      const identity = node("section", "");
      identity.className = "identity-note";
      identity.append(node("h4", messages.unknownIdentity), node("p", messages.unknownIdentityDetail));
      card.append(identity);
      narration = [detail, messages.unknownIdentityDetail].filter(Boolean).join(" ");
    }
    if (narration) window.clipNarration?.addTo(card, narration, range, video, locale);
    const observations = node("dl", "");
    observations.className = "observations";
    const speech = node("div", "");
    const quote = node("blockquote", finding.transcript?.trim() || messages.noTranscript);
    quote.dir = "auto";
    if (/[ก-๙]/.test(finding.transcript || "")) quote.lang = "th";
    const words = node("dd", "");
    words.append(quote);
    speech.append(node("dt", messages.heard), words);
    const label = node("div", "");
    const labelText = node("dd", finding.labelText?.trim() || messages.noLabel);
    labelText.dir = "auto";
    if (/[ก-๙]/.test(finding.labelText || "")) labelText.lang = "th";
    label.append(node("dt", messages.endFrame), labelText);
    observations.append(speech, label);
    card.append(observations);
    const link = state !== "unknown" && sourceLink(finding.source, state);
    if (link) card.append(link);
    findingsList.append(card);
  }
  for (const review of report.screenComparisons || []) {
    const { startMs, endMs } = review;
    if (!Number.isInteger(startMs) || !Number.isInteger(endMs) || endMs <= startMs || startMs < 0) continue;
    const card = node("li", "");
    card.className = "finding printed-detail";
    card.dataset.state = "printed";
    card.append(replayButton(startMs, endMs));
    appendReview(card, review, "match", "h3");
    const description = locale === "th" ? review.detailTh : review.detailEn;
    if (description) window.clipNarration?.addTo(card, description, `${timestamp(startMs)}–${timestamp(endMs)}`, video, locale);
    if (review.labelText) {
      const evidence = node("details", "");
      evidence.open = true;
      const quote = node("blockquote", review.labelText);
      quote.dir = "auto";
      evidence.append(node("summary", messages.frameText), quote);
      card.append(evidence);
    }
    findingsList.append(card);
  }
  resultsTitle.textContent = complete ? messages.finding : messages.partialFindings;
  noFindings.hidden = !complete || findingsList.children.length > 0;
  results.hidden = false;
}

function showFindings(report, complete, seconds) {
  reportOnScreen = { report, complete };
  renderFindings(reportOnScreen);
  setStatus(complete ? "complete" : "partial", {
    checked: report.checkedWindows, total: report.totalWindows, count: findingsList.children.length, seconds
  });
  resultsTitle.focus();
}

language.onChange(() => {
  window.clipNarration?.stop();
  updateSelection();
  if (reportOnScreen) renderFindings(reportOnScreen);
  renderMessages();
});

form.addEventListener("submit", event => {
  event.preventDefault();
  return checkSelected();
});

function failureKey(reason) {
  if (/incomplete|ends early/i.test(reason)) return "incomplete";
  if (/no (decodable )?audio/i.test(reason)) return "noAudio";
  if (/duration|60 seconds/i.test(reason)) return "duration";
  if (/busy|still being checked/i.test(reason)) return "busy";
  if (/50 MiB|non-empty/i.test(reason)) return "fileSize";
  if (/4096/i.test(reason)) return "resolution";
  if (/not installed|recognition failed/i.test(reason)) return "unavailable";
  if (/MP4|video (track|frames)/i.test(reason)) return "unplayable";
  return "failed";
}

async function checkSelected() {
  if (!selected || check.disabled) return;
  const current = new AbortController();
  const started = performance.now();
  request = current;
  check.disabled = true;
  setStatus("checking");
  showError();
  clearFindings();
  const data = new FormData();
  data.append("video", selected);
  try {
    const response = await fetch("/api/clips/analyze", { method: "POST", body: data, signal: current.signal });
    const payload = await response.json().catch(() => null);
    if (request !== current) return;
    const hasReport = Array.isArray(payload?.findings) && Number.isInteger(payload.checkedWindows)
      && Number.isInteger(payload.totalWindows);
    if (!response.ok) {
      if (hasReport && payload.error) {
        showFindings(payload, false);
        const range = `${timestamp(payload.error.startMs)}–${timestamp(payload.error.endMs)}`;
        showError(failureKey(payload.error.detail), range);
        return;
      }
      throw new Error(typeof payload?.detail === "string" ? payload.detail : `Clip check failed (HTTP ${response.status}).`);
    }
    if (!hasReport || payload.checkedWindows !== payload.totalWindows) throw new Error("The analyzer returned an incomplete result. Try again.");
    const seconds = ((performance.now() - started) / 1000).toFixed(1);
    showFindings(payload, true, seconds);
  } catch (failure) {
    if (request !== current) return;
    if (results.hidden) setStatus();
    showError(failure instanceof TypeError ? "network" : failureKey(failure.message));
  } finally {
    if (request === current) {
      request = undefined;
      check.disabled = Boolean(video.error);
    }
  }
}

window.addEventListener("pagehide", event => {
  window.clipNarration?.stop();
  if (event.persisted) return;
  sampleLoad?.abort();
  request?.abort();
  if (previewUrl) URL.revokeObjectURL(previewUrl);
});


// Rehearsal links use the same MP4 and upload path as the two case buttons.
const linkedCase = new URLSearchParams(window.location.search).get("case");
if (linkedCase === "allergin" || linkedCase === "sidegra") openSample(linkedCase);

// A teammate without a local excerpt can still open the publisher's original and our dated review.
window.addEventListener("DOMContentLoaded", () => {
  for (const id of recordedAds) enableLocalAd(id);
});

async function enableLocalAd(id) {
  let available = false;
  try {
    const response = await fetch(samplePath(id), { method: "HEAD", cache: "no-store" });
    available = response.ok && response.headers.get("content-type")?.startsWith("video/mp4");
  } catch { /* Keep the publisher link available when no local excerpt can be loaded. */ }
  document.getElementById("sample-" + id).hidden = !available;
  if (linkedCase !== id || selectionChanged) return;
  if (available) {
    openSample(id);
  } else {
    const review = document.getElementById("review-" + id);
    const details = review.querySelector("details");
    if (details) details.open = true;
    review.scrollIntoView({ block: "nearest" });
  }
}
