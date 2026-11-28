"use strict";

// Popup side of the AI product check. background.js does the work and stores
// the result in chrome.storage.session, so closing the popup does not cancel it.
(() => {
  const $ = id => document.getElementById(id);
  const button = $("investigate");
  const box = $("agentResult");
  const MARKS = { warning: "!", concern: "!", mismatch: "!", match: "✓", unknown: "?", quiet: "–", running: "…", error: "×" };
  let tab = null;

  function render(item) {
    if (!item || !tab || item.tabId !== tab.id) { box.hidden = true; button.removeAttribute("aria-busy"); return; }
    box.hidden = false;
    const running = item.status === "running";
    button.toggleAttribute("aria-busy", running);
    button.disabled = running;
    const r = item.result || {};
    const state = running ? "running" : item.status === "error" ? "error" : r.state;
    box.dataset.result = state;
    $("agentMark").textContent = MARKS[state] || "?";
    const advice = !running && item.status !== "error" ? checkBeforeBuyingCopy.buyingAdvice(r) : null;
    $("agentTitle").textContent = running ? "กำลังตรวจสอบ…" : item.status === "error" ? "ตรวจไม่สำเร็จ" : advice.th;
    $("agentEnglish").textContent = running ? "Reading the label and searching official sites (10–30 s)"
      : item.status === "error" ? item.error : advice.en;
    $("agentDetail").textContent = advice ? [advice.detailTh, r.detailTh].filter(Boolean).join(" ") : "";
    $("agentDetailEn").textContent = advice ? [advice.detailEn, r.detailEn].filter(Boolean).join(" ") : "";
    const look = r.steps?.find(s => s.step === "look");
    const seen = look ? [look.observation.product_name, ...look.numbers.map(n => n.text)].filter(Boolean).join(" · ") : "";
    $("agentSeen").textContent = seen ? "Read from the frame: " + seen : "";
    $("agentLinks").replaceChildren(...(r.sources || []).slice(0, 3).map(source => {
      const a = document.createElement("a");
      a.href = source.url; a.target = "_blank"; a.rel = "noopener noreferrer";
      a.textContent = (source.title || source.url) + (source.date ? " · " + source.date : "") + " ↗";
      return a;
    }));
  }

  button.addEventListener("click", async () => {
    if (!tab) return;
    render({ status: "running", tabId: tab.id });
    const outcome = await chrome.runtime.sendMessage({ type: "INVESTIGATE", tabId: tab.id, windowId: tab.windowId }).catch(err => ({ status: "error", tabId: tab.id, error: err.message }));
    if (outcome) render(outcome);
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "session" && changes.investigation) render(changes.investigation.newValue);
  });

  chrome.tabs.query({ active: true, currentWindow: true }).then(async ([active]) => {
    tab = active || null;
    button.disabled = !tab;
    render((await chrome.storage.session.get("investigation")).investigation);
  });
})();
