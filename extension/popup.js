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

  function officialUrl(value) {
    try {
      const url = new URL(value);
      const host = url.hostname;
      if (url.protocol === "https:" && !url.username && !url.password &&
          (host.endsWith(".fda.moph.go.th") || host === "fda.moph.go.th" ||
           ["www.antifakenewscenter.com", "antifakenewscenter.com", "www.fda.gov", "www.gov.uk"].includes(host))) return url.href;
    } catch { /* An absent source leaves the finding readable. */ }
    return null;
  }

  function render() {
    const running = state.active || state.status === "starting";
    const supported = isSupportedTab(selectedTab?.url);
    const finding = running && state.finding;
    const labels = { idle: "Off", starting: "Starting…", monitoring: "On", error: "Unavailable" };
    element("statusTag").textContent = labels[state.status] || (running ? "On" : "Off");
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
    const marks = { warning: "⚠", match: "✓", unknown: "?" };
    const mark = finding && marks[finding.state];
    element("latest").hidden = !mark;
    if (mark) {
      element("latest").dataset.result = finding.state;
      element("findingMark").textContent = mark;
      element("findingTitle").textContent = finding.titleTh;
      element("findingEnglish").textContent = finding.titleEn;
      element("findingDetail").textContent = finding.detailTh;
    }
    const source = element("source");
    const url = mark && officialUrl(finding.source?.url);
    source.hidden = !url;
    if (url) {
      source.href = url;
      source.textContent = [finding.source.title, finding.source.date].filter(Boolean).join(" · ") + " ↗";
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
      const [tabs, next] = await Promise.all([
        chrome.tabs.query({ active: true, currentWindow: true }),
        chrome.runtime.sendMessage({ type: "GET_STATE" })
      ]);
      selectedTab = tabs[0];
      if (before === statusRevision) receive(next);
    } catch {
      operationError = "Chrome could not read the current tab. Open a streaming website and try again.";
    }
    render();
  }

  const textStates = {
    warning: ["พบคำเตือนอย่างเป็นทางการ", "Official warning"],
    unverified: ["ยังยืนยันคำกล่าวอ้างไม่ได้", "Claim unverified"],
    unclear: ["ระบุผลิตภัณฑ์ไม่ได้", "Product unclear"],
    no_claim: ["ไม่พบคำกล่าวอ้างด้านสุขภาพ", "No health claim found"]
  };

  function textNode(tag, value, lang) {
    const node = document.createElement(tag);
    node.textContent = value;
    if (lang) node.lang = lang;
    return node;
  }

  function appendSource(container, record) {
    const href = officialUrl(record.source_url);
    if (!href) return;
    const link = textNode("a", [record.source_title || record.authority || "Official source", record.source_date]
      .filter(Boolean).join(" · "), "en");
    link.href = href;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    container.append(link);
  }

  function renderTextFinding(container, finding) {
    if (!Object.hasOwn(textStates, finding?.status) || !Array.isArray(finding.claims)) {
      throw new Error("ผลการตรวจอ่านไม่ได้ · The analyzer returned an unreadable result.");
    }
    const [thai, english] = textStates[finding.status];
    const heading = textNode("h2", thai);
    heading.id = "textResultHeading";
    heading.tabIndex = -1;
    container.dataset.result = finding.status;
    container.append(heading, textNode("span", english, "en"));

    if (!finding.claims.length) {
      container.append(textNode("p", finding.explanation_th, "th"), textNode("p", finding.explanation_en, "en"));
    } else {
      const claims = document.createElement("ol");
      for (const claim of finding.claims) {
        const item = document.createElement("li");
        item.append(textNode("strong", textStates[claim.status][0], "th"));
        if (claim.product) item.append(textNode("p", claim.product));
        const quote = textNode("blockquote", claim.claim);
        quote.dir = "auto";
        item.append(quote, textNode("p", claim.explanation_th, "th"), textNode("p", claim.explanation_en, "en"));
        appendSource(item, claim);
        if (claim.regulatory_comparisons.length) {
          const details = document.createElement("details");
          const summary = textNode("summary", "แนวทางหน่วยงานกำกับ ");
          summary.append(textNode("span", "Regulatory guidance", "en"));
          const guidance = document.createElement("ul");
          for (const comparison of claim.regulatory_comparisons) {
            const rule = document.createElement("li");
            rule.append(textNode("strong", comparison.authority, "en"));
            rule.append(textNode("p", comparison.explanation_th, "th"), textNode("p", comparison.explanation_en, "en"));
            appendSource(rule, comparison);
            guidance.append(rule);
          }
          details.append(summary, guidance);
          item.append(details);
        }
        claims.append(item);
      }
      container.append(claims);
    }
    container.hidden = false;
    heading.focus();
  }

  const textForm = element("textForm");
  textForm.addEventListener("submit", async event => {
    event.preventDefault();
    const fields = element("textInputs");
    if (fields.disabled) return;
    const progress = element("textStatus");
    const error = element("textError");
    const result = element("textResult");
    result.hidden = error.hidden = true;
    result.replaceChildren();
    const payload = Object.fromEntries(new FormData(textForm));
    if (!payload.transcript.trim() && !payload.text.trim()) {
      error.textContent = "ใส่คำถอดเสียงหรือข้อความโฆษณา · Enter a transcript or promotional text.";
      error.hidden = false;
      return;
    }
    fields.disabled = true;
    progress.textContent = "กำลังตรวจข้อความ · Checking text…";
    progress.hidden = false;
    try {
      const reply = await chrome.runtime.sendMessage({ type: "ANALYZE_TEXT", payload });
      if (reply?.finding) {
        renderTextFinding(result, reply.finding);
      } else if (reply?.error === "timeout") {
        throw new Error("ตรวจข้อความไม่ทันเวลา · The analyzer timed out. Try again.");
      } else if (reply?.error === "unavailable" || reply?.error === 404) {
        throw new Error("เปิดตัววิเคราะห์ข้อความก่อน · Start the analyzer with text analysis enabled.");
      } else if (reply?.detail) {
        throw new Error("ตรวจข้อความไม่ได้ · " + reply.detail);
      } else {
        throw new Error("ตรวจข้อความไม่ได้ · The analyzer could not check this text.");
      }
    } catch (cause) {
      error.textContent = cause.message;
      error.hidden = false;
    } finally {
      progress.hidden = true;
      fields.disabled = false;
    }
  });

  void load();
})();
