(() => {
  "use strict";
  const element = id => document.getElementById(id);
  const action = element("action");
  let selectedTab;
  let state = { status: "idle", active: false };
  let busy = false;
  let statusRevision = 0;
  let operationError = "";

  function isSupportedTab(url) {
    try {
      const page = new URL(url);
      return ["https:", "http:"].includes(page.protocol)
        && page.hostname !== "chromewebstore.google.com"
        && !(page.hostname === "chrome.google.com" && page.pathname.startsWith("/webstore"));
    } catch {
      return false;
    }
  }

  function render() {
    const running = state.active || state.status === "starting";
    const supported = isSupportedTab(selectedTab?.url);
    const finding = running && state.finding;
    const labels = { idle: "Off", starting: "Starting…", monitoring: "On", error: "Unavailable" };
    element("statusTag").textContent = state.waiting ? "Waiting" : labels[state.status] || (running ? "On" : "Off");
    element("statusTag").dataset.active = String(running);
    const title = running ? state.tabTitle || "Monitored tab" : selectedTab?.title || "";
    const otherTab = running && selectedTab && selectedTab.id !== state.tabId;
    element("tabName").textContent = otherTab ? "กำลังตรวจอีกแท็บ · " + title : title;
    element("captureNote").hidden = Boolean(running);
    action.dataset.action = running ? "stop" : "start";
    action.disabled = busy || (!running && !supported);
    element("actionThai").textContent = running ? "หยุดตรวจ" : "เริ่มตรวจแท็บนี้";
    element("actionEnglish").textContent = running ? "Stop checking" : "Start checking this tab";
    const error = operationError || (state.status === "error" && state.message)
      || (!running && selectedTab && !supported && "Open a regular website with a playing video, then open this extension again.");
    element("error").textContent = error || "";
    element("error").hidden = !error;
    if (error && /analy[sz]er|127\.0\.0\.1|service/i.test(error)) element("setup").open = true;
    const marks = { quiet: "●", warning: "⚠", match: "✓", unknown: "?" };
    const kind = finding?.state || (state.status === "monitoring" && !state.waiting ? "quiet" : null);
    const mark = !otherTab && marks[kind];
    element("latest").hidden = !mark;
    if (mark) {
      const advice = checkBeforeBuyingCopy.buyingAdvice(finding);
      element("latest").dataset.result = kind;
      element("findingMark").textContent = mark;
      element("findingTitle").textContent = advice.th;
      element("findingEnglish").textContent = advice.en;
      element("findingDetail").textContent = [advice.detailTh, finding?.detailTh].filter(Boolean).join(" ");
      element("findingDetailEn").textContent = [advice.detailEn, finding?.detailEn].filter(Boolean).join(" ");
    }
    const source = element("source");
    const url = mark && checkBeforeBuyingCopy.sourceUrl(finding?.source?.url);
    source.hidden = !url;
    if (url) {
      source.href = url;
      source.textContent = checkBeforeBuyingCopy.sourceLabel(finding.source);
    } else {
      source.removeAttribute("href");
      source.textContent = "";
    }
  }

  function receive(next) {
    if (!next || !next.status) return;
    state = next;
    operationError = "";
    statusRevision++;
    render();
  }

  chrome.runtime.onMessage.addListener(message => {
    if (message.type === "STATE_CHANGED") receive(message.state);
  });

  action.addEventListener("click", async () => {
    if (busy) return;
    const stop = state.active || state.status === "starting";
    busy = true;
    operationError = "";
    render();
    try {
      const next = await chrome.runtime.sendMessage(stop ? { type: "STOP" } : { type: "START", tabId: selectedTab.id });
      if (next?.error) operationError = next.error;
      else receive(next);
    } catch {
      operationError = "Chrome could not contact the extension. Reopen the toolbar popup and try again.";
    } finally {
      busy = false;
      render();
    }
  });

  async function load() {
    try {
      const before = statusRevision;
      const [tabs, next, shortcuts] = await Promise.all([
        chrome.tabs.query({ active: true, currentWindow: true }),
        chrome.runtime.sendMessage({ type: "GET_STATE" }),
        chrome.commands.getAll()
      ]);
      const binding = name => shortcuts.find(command => command.name === name)?.shortcut || "ยังไม่ได้ตั้ง · Unassigned";
      element("focusKey").textContent = binding("focus-sign");
      element("stopKey").textContent = binding("stop-monitoring");
      selectedTab = tabs[0];
      if (before === statusRevision) receive(next);
    } catch {
      operationError = "Chrome could not read the current tab. Open a streaming website and try again.";
    }
    render();
  }
  void load();
})();
