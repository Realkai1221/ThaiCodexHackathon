(() => {
  "use strict";
  if (globalThis.__checkBeforeBuyingOverlay) return;
  globalThis.__checkBeforeBuyingOverlay = true;

  const host = document.createElement("div");
  host.setAttribute("popover", "manual");
  host.setAttribute("lang", "th");
  host.style.cssText = "all:initial!important;position:fixed!important;inset:8px auto auto 8px!important;width:max-content!important;max-width:calc(100vw - 16px)!important;height:auto!important;margin:0!important;padding:0!important;border:0!important;background:transparent!important;z-index:2147483647!important;overflow:visible!important;color-scheme:light!important;";
  const shadow = host.attachShadow({ mode: "closed" });
  // Static extension markup. Recognition output is assigned through textContent.
  shadow.innerHTML = `
    <style>
      :host { direction:ltr; font:15px/1.45 system-ui,Thonburi,"Leelawadee UI",sans-serif!important; }
      * { box-sizing:border-box; } [hidden] { display:none!important; }
      .wrap { width:max-content; max-width:min(360px,calc(100vw - 16px)); color:#163c34; }
      button,a { font:inherit; cursor:pointer; }
      button:focus-visible,a:focus-visible,summary:focus-visible { outline:3px solid #2863bf; outline-offset:3px; }
      .strip { display:flex; align-items:stretch; gap:0; width:fit-content; max-width:100%; margin-left:auto; border:1px solid #75877c; border-radius:13px; background:#183e35; color:white; box-shadow:0 3px 18px #10241e32; }
      .toggle,.end { color:inherit; background:none; border:0; min-height:44px; min-width:44px; }
      .toggle { padding:8px 10px; display:flex; align-items:center; gap:9px; text-align:start; font-weight:700; border-radius:12px; }
      .symbol { display:grid; place-items:center; flex:0 0 22px; height:22px; line-height:1; font:800 17px/1 system-ui,sans-serif; }
      .labels { display:grid; }
      .thai { font-size:18px; line-height:1.3; }
      .english { font-size:14px; line-height:1.3; font-weight:550; margin-top:1px; }
      .arrow { font:600 14px/1 system-ui,sans-serif; }
      .end { padding:0 10px; font-size:15px; line-height:1.25; border-left:1px solid currentColor; border-radius:0 12px 12px 0; }
      .end span { display:block; }
      .wrap[data-kind="quiet"] .strip { background:#293f4c; border-color:#526877; }
      .wrap[data-kind="quiet"] .thai { font-size:16px; }
      .wrap[data-kind="quiet"] .symbol { color:#d8e8f0; height:12px; flex-basis:8px; font-size:12px; }
      .wrap[data-kind="warning"] .strip { background:#ffebe6; color:#76251d; border-color:#97372c; }
      .wrap[data-kind="match"] .strip { background:#e1f4df; color:#175236; border-color:#327348; }
      .wrap[data-kind="unknown"] .strip { background:#fff1c4; color:#5c4006; border-color:#916a1a; }
      .panel { width:344px; max-width:100%; margin:6px 0 0 auto; padding:14px; background:#fafaf6; color:#163c34; border:1px solid #9bad9d; border-radius:12px; box-shadow:0 5px 26px #10241e35; max-height:min(calc(100vh - 104px),420px); overflow:auto; overflow-wrap:anywhere; }
      p { margin:0; }.body-th { font-size:16px; font-weight:650; }.body-en,.quote,.notice { font-size:14px; margin-top:6px; }.quote { border-left:3px solid #a5b9a6; padding-left:7px; }
      .translation summary { display:none; font-size:14px; color:#124d3b; cursor:pointer; }
      .source,.lookup { display:flex; align-items:center; width:fit-content; min-height:44px; font-size:14px; color:#124d3b; font-weight:650; text-decoration:underline; text-underline-offset:2px; margin-top:6px; }
      .listen { margin-top:6px; min-height:44px; border:1px solid #9bad9d; border-radius:8px; background:#ecf2e4; padding:6px 10px; color:#163c34; font-weight:650; font-size:15px; }
      @media (max-width:700px), (max-height:480px) {
        .panel { width:300px; padding:10px 12px; }
        .translation summary { display:list-item; margin:3px 0; padding:4px 0; min-height:28px; }
        .actions { display:flex; align-items:center; gap:10px; }
        .actions .source { flex:1; }
        .actions .listen { flex:0 1 112px; }
      }
      .sr { position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%); }
    </style>
    <aside class="wrap" data-kind="quiet" aria-label="ชัวร์ก่อน (SureKon)">
      <div class="strip">
        <button class="toggle" aria-expanded="false" aria-controls="cb-panel"><span class="symbol" aria-hidden="true"></span>
          <span class="labels"><span class="thai"></span><span class="english" lang="en"></span></span><span class="arrow" aria-hidden="true">⌄</span>
        </button>
        <button class="end" aria-label="หยุดตรวจ · Stop monitoring"><span>หยุด</span><span lang="en">Stop</span></button>
      </div>
      <div class="panel" id="cb-panel" hidden>
        <p class="body-th"></p><details class="translation"><summary lang="en">English explanation</summary><p class="body-en" lang="en"></p></details><p class="quote" hidden></p>
        <a class="lookup" href="https://www.fda.moph.go.th/e-services/" target="_blank" rel="noopener noreferrer" hidden>ค้นผลิตภัณฑ์หรือใบอนุญาตโฆษณา · <span lang="en">Thai FDA lookup</span></a>
        <div class="actions"><a class="source" target="_blank" rel="noopener noreferrer" hidden></a>
        <button class="listen" hidden></button></div><p class="notice" role="status" hidden></p>
      </div>
      <span class="sr" role="status" aria-live="polite" aria-atomic="true"></span>
    </aside>`;
  const ui = key => shadow.querySelector("." + key);
  const fallback = {
    quiet: ["●", "กำลังตรวจสตรีม", "Monitoring this tab"],
    warning: ["⚠", "มีคำเตือนจาก อย.", "Official warning"],
    match: ["✓", "พาราเซตามอล 500 มก. ตรงทะเบียน", "Paracetamol 500 mg matches the record"],
    unknown: ["?", "ยังยืนยันไม่ได้", "Unable to verify"]
  };
  let running = false;
  let sessionId = null;
  let findingKey = "";
  let principalVideo = null;
  let speechRun = null;
  let positionFrame = 0;
  const compact = window.matchMedia("(max-width:700px), (max-height:480px)");
  function setTranslationLayout() {
    ui("translation").open = !compact.matches;
    schedulePosition();
  }
  compact.addEventListener("change", setTranslationLayout);
  setTranslationLayout();

  function send(message) {
    return chrome.runtime.sendMessage(message).catch(() => null);
  }
  function notice(message) {
    ui("notice").textContent = message;
    ui("notice").hidden = !message;
  }
  function expand(open) {
    const panel = ui("panel");
    if (!open && panel.contains(shadow.activeElement)) ui("toggle").focus({ preventScroll: true });
    panel.hidden = !open;
    ui("toggle").setAttribute("aria-expanded", String(open));
    ui("arrow").textContent = open ? "⌃" : "⌄";
    schedulePosition();
  }
  function attach() {
    if (!host.isConnected) document.documentElement.append(host);
    if (typeof host.showPopover === "function" && !host.matches(":popover-open")) host.showPopover();
  }
  function finishSpeech(cancel) {
    const run = speechRun;
    if (!run) return;
    speechRun = null;
    clearTimeout(run.timer);
    if (cancel && run.utterance) window.speechSynthesis.cancel();
    ui("listen").textContent = "ฟังคำอธิบาย · Listen in Thai";
    void send({ type: "READ_ALOUD", active: false });
  }
  ui("listen").addEventListener("click", async () => {
    if (speechRun) {
      finishSpeech(true);
      return;
    }
    if (!running || ui("listen").hidden) return;
    const synth = window.speechSynthesis;
    const voice = synth?.getVoices().find(v => /^th(?:[-_]|$)/i.test(v.lang) && v.localService);
    if (!voice) {
      notice("อุปกรณ์นี้ไม่มีเสียงอ่านภาษาไทย · A local Thai voice is unavailable on this device.");
      return;
    }
    const text = globalThis.checkBeforeBuyingCopy.speechText(ui("thai").textContent + " " + ui("body-th").textContent);
    const run = {};
    speechRun = run;
    notice("");
    const ack = await send({ type: "READ_ALOUD", active: true });
    if (speechRun !== run) return;
    if (ack?.ok !== true) {
      finishSpeech(false);
      notice("เปิดเสียงอ่านไม่ได้ · Could not start Thai read-aloud.");
      return;
    }
    const utterance = new SpeechSynthesisUtterance(text);
    run.utterance = utterance;
    utterance.voice = voice;
    utterance.lang = voice.lang;
    utterance.onend = () => { if (speechRun === run) finishSpeech(false); };
    utterance.onerror = () => {
      if (speechRun !== run) return;
      finishSpeech(false);
      notice("เปิดเสียงอ่านไม่ได้ · Could not play the Thai explanation.");
    };
    run.timer = setTimeout(() => { if (speechRun === run) finishSpeech(true); }, 45000);
    ui("listen").textContent = "หยุดฟัง · Stop audio";
    synth.speak(utterance);
  });
  ui("toggle").addEventListener("click", () => expand(ui("panel").hidden));
  ui("end").addEventListener("click", async () => {
    if (!running) { hide(); return; }
    const result = await send({ type: "STOP" });
    if (!result || result.error) {
      expand(true);
      notice("เปิดส่วนขยายเพื่อหยุดตรวจ · Open the extension toolbar to stop monitoring.");
    } else if (!result.active) hide();
  });
  shadow.addEventListener("keydown", event => {
    if (event.key === "Escape" && !ui("panel").hidden) {
      expand(false);
      ui("toggle").focus({ preventScroll: true });
      event.preventDefault();
      event.stopPropagation();
    }
  });
  function hide() {
    finishSpeech(true);
    running = false;
    sessionId = null;
    principalVideo = null;
    findingKey = "";
    expand(false);
    host.remove();
  }
  function display(state) {
    if (state?.status === "error" && host.isConnected) {
      hide();
      attach();
      ui("wrap").dataset.kind = "unknown";
      ui("symbol").textContent = "!";
      ui("thai").textContent = "การตรวจหยุดลง";
      ui("english").textContent = "Monitoring stopped";
      ui("toggle").setAttribute("aria-label", "การตรวจหยุดลง · Monitoring stopped");
      ui("sr").textContent = "การตรวจหยุดลง · Monitoring stopped";
      ui("body-th").textContent = "เปิดส่วนขยายเพื่อเริ่มตรวจอีกครั้ง";
      ui("body-en").textContent = state.message || "Open the toolbar to restart the checker.";
      for (const name of ["quote", "source", "lookup", "listen", "notice"]) ui(name).hidden = true;
      ui("source").removeAttribute("href");
      const end = ui("end");
      end.setAttribute("aria-label", "ปิด · Dismiss");
      end.children[0].textContent = "ปิด";
      end.children[1].textContent = "Dismiss";
      return;
    }
    if (!state || (!state.active && state.status !== "starting")) { hide(); return; }
    if (sessionId !== state.id) { hide(); sessionId = state.id; }
    running = true;
    attach();
    const end = ui("end");
    end.setAttribute("aria-label", "หยุดตรวจ · Stop monitoring");
    end.children[0].textContent = "หยุด";
    end.children[1].textContent = "Stop";
    const finding = state.finding;
    const kind = finding && Object.hasOwn(fallback, finding.state) ? finding.state : "quiet";
    const waiting = Boolean(state.waiting && kind === "quiet");
    const advice = globalThis.checkBeforeBuyingCopy.buyingAdvice(finding);
    const key = JSON.stringify([kind, advice.th, finding?.titleTh, finding?.detailTh, finding?.source?.url, finding?.source?.date, state.status, waiting]);
    const changed = key !== findingKey;
    if (changed) {
      finishSpeech(true);
      expand(false);
      notice("");
      findingKey = key;
    }
    const current = kind === "quiet" ? null : finding;
    const [symbol, title, english] = fallback[kind];
    const starting = state.status === "starting";
    let thai = advice.th;
    let translation = advice.en;
    // Keep the matched ingredient and strength on the collapsed sign.
    if (kind === "match") {
      thai = (current.titleTh || title) + " · " + thai;
      translation = (current.titleEn || english) + " · " + translation;
    } else if (starting || waiting) {
      thai = waiting ? "กำลังรอคิวตรวจ" : "กำลังเริ่มตรวจ";
      translation = waiting ? "Waiting for analyzer" : "Starting checker";
    }
    ui("wrap").dataset.kind = kind;
    ui("symbol").textContent = symbol;
    ui("thai").textContent = thai;
    ui("english").textContent = translation;
    ui("toggle").setAttribute("aria-label", thai + " · " + translation);
    if (changed) ui("sr").textContent = thai + " · " + translation;
    const reasonTh = waiting ? "ตัววิเคราะห์กำลังทำงาน ระบบจะตรวจช่วงถัดไปให้อัตโนมัติ" : current?.detailTh;
    const reasonEn = waiting ? "The analyzer is busy. It will check the next available segment." : current?.detailEn;
    ui("body-th").textContent = [advice.detailTh, reasonTh].filter(Boolean).join(" ");
    ui("body-en").textContent = [advice.detailEn, reasonEn].filter(Boolean).join(" ");
    const quote = current?.printedQuote || current?.transcript;
    ui("quote").hidden = !quote;
    ui("quote").textContent = quote ? "“" + quote + "”" : "";
    const url = globalThis.checkBeforeBuyingCopy.sourceUrl(current?.source?.url);
    ui("source").hidden = !url;
    if (url) {
      ui("source").href = url;
      ui("source").textContent = globalThis.checkBeforeBuyingCopy.sourceLabel(current.source);
    } else {
      ui("source").removeAttribute("href");
      ui("source").textContent = "";
    }
    ui("lookup").hidden = starting || waiting || !["unknown", "quiet"].includes(kind);
    ui("listen").hidden = starting;
    if (!speechRun) ui("listen").textContent = "ฟังคำอธิบาย · Listen in Thai";
    schedulePosition();
  }

  function visibleRect(element) {
    if (!element || !element.isConnected) return null;
    const { left, top, right, bottom } = element.getBoundingClientRect();
    const w = window.innerWidth, h = window.innerHeight;
    const x = Math.max(0, left), y = Math.max(0, top);
    const width = Math.min(right, w) - x, height = Math.min(bottom, h) - y;
    if (width <= 0 || height <= 0 || !w || !h) return null;
    return { x: x / w, y: y / h, width: width / w, height: height / h };
  }
  function mainVideo() {
    let selected = null, area = 0;
    for (const video of document.querySelectorAll("video")) {
      const rect = visibleRect(video);
      if (!rect || rect.width * rect.height <= area) continue;
      const style = getComputedStyle(video);
      if (style.visibility === "hidden" || Number(style.opacity) === 0) continue;
      area = rect.width * rect.height;
      selected = video;
    }
    return selected;
  }
  function positionNearVideo(video) {
    if (!host.isConnected) return;
    const { width, height } = host.getBoundingClientRect();
    const gap = 8;
    const w = window.innerWidth, h = window.innerHeight;
    let left = Math.max(gap, w - width - gap), top = gap;
    const visible = visibleRect(video);
    if (visible) {
      const x = visible.x * w, y = visible.y * h;
      const right = x + visible.width * w, bottom = y + visible.height * h;
      // Prefer the nearest outside edge that obscures the least of the video.
      // The first choice also serves a full-viewport player with no free edge.
      const candidates = [
        [right - width - gap, y + gap], [right + gap, y], [x - width - gap, y],
        [right - width, bottom + gap], [right - width, y - height - gap]
      ];
      let best = Infinity;
      for (const [candidateX, candidateY] of candidates) {
        const cx = Math.max(gap, Math.min(candidateX, w - width - gap));
        const cy = Math.max(gap, Math.min(candidateY, h - height - gap));
        const overlap = Math.max(0, Math.min(right, cx + width) - Math.max(x, cx)) *
          Math.max(0, Math.min(bottom, cy + height) - Math.max(y, cy));
        if (overlap < best) { best = overlap; left = cx; top = cy; }
      }
    }
    host.style.setProperty("left", Math.round(left) + "px", "important");
    host.style.setProperty("top", Math.round(top) + "px", "important");
  }
  function schedulePosition() {
    if (!host.isConnected || positionFrame) return;
    positionFrame = requestAnimationFrame(() => {
      positionFrame = 0;
      positionNearVideo(mainVideo());
    });
  }
  window.addEventListener("scroll", schedulePosition, { capture: true, passive: true });
  window.addEventListener("resize", schedulePosition);
  new ResizeObserver(schedulePosition).observe(ui("wrap"));
  function clearSegment() {
    if (!running) return;
    display({ active: true, status: "monitoring", id: sessionId, finding: null });
    void send({ type: "RESET_SEGMENT" });
  }
  function mediaChanged(event) {
    if (!running || !(event.target instanceof HTMLVideoElement)) return;
    if (event.target === principalVideo || event.target === mainVideo()) clearSegment();
  }
  for (const event of ["seeking", "emptied", "loadstart"])
    document.addEventListener(event, mediaChanged, true);
  document.addEventListener("fullscreenchange", () => {
    if (!running) return;
    if (typeof host.hidePopover === "function" && host.matches(":popover-open")) host.hidePopover();
    attach();
    schedulePosition();
  });
  chrome.runtime.onMessage.addListener((message, _sender, respond) => {
    if (message.type === "SHOW_STATE") {
      display(message.state);
      respond({ ok: true });
    } else if (message.type === "FOCUS_SIGN") {
      if (running && host.isConnected) ui("toggle").focus({ preventScroll: true });
      respond({ ok: running && shadow.activeElement === ui("toggle") });
    } else if (message.type === "CAPTURE_LAYOUT") {
      const video = mainVideo();
      if (principalVideo && video && video !== principalVideo) clearSegment();
      principalVideo = video;
      positionNearVideo(video);
      respond({
        videoRect: visibleRect(video),
        overlayRect: visibleRect(host),
        viewport: { width: window.innerWidth, height: window.innerHeight }
      });
    }
  });
  // Chrome may populate installed voices asynchronously after the first lookup.
  window.speechSynthesis?.getVoices();
})();
