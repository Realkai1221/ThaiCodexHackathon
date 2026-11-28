/* UI for check.html. The decision logic lives in claim-engine.js. */
(() => {
  "use strict";
  const { check, noticeLabel, CATEGORY } = window.CBB_ENGINE;
  const DATA = window.CBB_DATA;
  const $ = id => document.getElementById(id);

  // Products and numbers come from the cited FDA notices; sentences are recreations.
  const SAMPLES = [
    { id: "planty", name: "Planty Life", said: "ครีมนี้ใช้รักษาข้ออักเสบได้ค่ะ", label: "Planty Life", record: "planty-life" },
    { id: "sara", name: "SARA 1A 821/43", said: "บนฉลากเขียนว่า พาราเซตามอล 500 มิลลิกรัมค่ะ", label: "ซาร่า 1A 821/43", record: "sara-500" },
    { id: "sara-wrong", name: "SARA, wrong strength", said: "ยาซาร่าตัวนี้ พาราเซตามอล 1000 มิลลิกรัมค่ะ", label: "ซาร่า 1A 821/43" },
    { id: "ya-phi-bok", name: "“Ya Phi Bok” capsules", said: "สูตรลับจากสิ่งศักดิ์สิทธิ์ รักษาได้ครอบจักรวาลค่ะ", label: "แคปซูล เลข อย. 39-1-05865-5-0141", record: "ya-phi-bok" },
    { id: "black-magic", name: "Black Magic Plus", said: "กลูต้าตัวนี้ กินแล้วขาวจริงค่ะ", label: "แบล็ค เมจิก พลัส", record: "black-magic-plus" },
    { id: "any-supplement", name: "Any supplement · diabetes", said: "กินทุกวัน รักษาเบาหวานให้หายขาด ปลอดภัย 100%", label: "อาหารเสริมสมุนไพร", rule: "supplement-claims" },
    { id: "hidden", name: "Hidden label", said: "ครีมนี้รักษาโรคข้อได้ค่ะ", label: "" },
    { id: "negated", name: "Negated claim", said: "ครีมนี้ไม่ได้รักษาโรคข้อนะคะ", label: "" },
    { id: "price", name: "Price only", said: "วันนี้ราคาเก้าสิบเก้าบาทค่ะ", label: "" }
  ];
  const ICON = { warning: "!", concern: "!", mismatch: "!", match: "✓", unknown: "?", quiet: "–", idle: "·" };

  const said = $("said"), label = $("label"), lot = $("lot"), card = $("resultCard");
  const listen = $("listenButton"), mic = $("micButton"), micStatus = $("micStatus");
  let current = null;
  let activeSample = null;
  let notices = [], catalogRequest, online;
  const lookup = $("noticeLookup");

  function loadNotices() {
    if (!catalogRequest) catalogRequest = fetch("./data/counterfeit-notices.json")
      .then(response => {
        if (!response.ok) throw Error("Notice index unavailable");
        return response.json();
      }).then(data => { notices = data.notices; return true; })
      .catch(() => { catalogRequest = null; return false; });
    return catalogRequest;
  }
  function cancelLookup() {
    online?.abort();
    online = null;
    lookup.hidden = true;
    lookup.replaceChildren();
  }

  const dateEn = iso => new Date(iso + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  const formatNumber = key => /^\d{13}$/.test(key) ? key.replace(/^(\d{2})(\d)(\d{5})(\d)(\d{4})$/, "$1-$2-$3-$4-$5") : key.replace(/^(\d+[A-Z])/, "$1 ");
  function el(tag, attrs, ...children) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === "text") node.textContent = v; else node.setAttribute(k, v === true ? "" : v);
    }
    for (const child of children.flat()) if (child != null) node.append(child);
    return node;
  }
  function setLink(link, source) {
    link.hidden = !source;
    if (!source) { link.removeAttribute("href"); return; }
    link.href = source.url;
    link.querySelector("[data-source-label]").textContent = source.titleTh.split(" · ")[0] + " · " + dateEn(source.date);
    link.setAttribute("aria-label", source.title + ", " + dateEn(source.date) + " (opens in a new tab)");
    link.title = source.title;
  }

  function step(tone, mark, title, ...body) {
    return el("li", null, el("span", { class: "trace-mark", "data-tone": tone, "aria-hidden": "true", text: mark }),
      el("span", { class: "trace-copy" }, el("b", { text: title }), ...body));
  }
  function chip(text, lang) { return el("span", { class: "chip", lang, text }); }

  function renderTrace(result) {
    const list = $("traceList");
    list.replaceChildren();
    if (result.state === "idle") {
      list.append(step("", "1", "Claim", el("span", { text: "Waiting for what the seller said." })));
      return;
    }
    // 1. Claim heard.
    const heard = result.heard;
    if (result.reason && heard.length) {
      list.append(step("miss", "1", "Claim heard, not counted",
        el("span", null, ...heard.map(c => chip(c.th, "th"))),
        el("span", { text: { negation: "Negated by ", question: "Asked as a question: ", report: "Reports a warning: " }[result.reason.kind] }, el("q", { lang: "th", text: result.reason.text }))));
    } else if (result.claims.length || result.label) {
      list.append(step("hit", "1", "Claim heard",
        el("span", null, ...result.claims.map(c => chip(c.th + " · " + c.en, "th")),
          result.label ? chip("ฉลาก · " + result.label.ingredient + " " + result.label.strengthMg + " mg", "th") : null),
        el("q", { lang: "th", text: (result.claims[0] || result.label).text })));
    } else {
      list.append(step("", "1", "Claim heard", el("span", { text: result.reason ? "No claim: " + result.detailEn : "No health claim or label detail." })));
    }
    // 2. Product.
    const id = result.identity;
    const cat = id.category ? CATEGORY[id.category] : null;
    if (result.notice) {
      list.append(step("hit", "2", "Printed product and lot", el("span", { text: result.notice.name + " · " + result.lot })));
    } else if (result.relatedNotice) {
      list.append(step("miss", "2", "Related publication", el("span", { text: "A notice names " + result.relatedNotice.name + ". The lot on this pack is unverified." })));
    } else if (id.record) {
      list.append(step("hit", "2", "Product identified",
        el("span", { text: id.record.name + " · " + id.record.nameTh + " — matched by " + (id.by === "number" ? "the number on the label" : "name") + "." }),
        cat ? el("span", null, chip(cat[0] + " · " + cat[1], "th")) : null));
    } else if (id.number) {
      const shape = { food: "has the 13-digit pattern of a Thai food serial number (เลขสารบบอาหาร), so it is food or a supplement, not a medicine.",
        drug: "has the pattern of a Thai drug registration number.", plain13: "has 13 digits; its type is not determined." }[id.number.kind];
      list.append(step(id.number.kind === "plain13" ? "miss" : "hit", "2", "Number on the label",
        el("span", null, chip(id.number.text), " " + shape + " It is not in the reviewed records. Confirm it at fda.moph.go.th or LINE @FDAThai.")));
    } else if (id.category) {
      list.append(step("hit", "2", "Product type", el("span", null, chip(cat[0] + " · " + cat[1], "th"), " described in the text. Brand not identified.")));
    } else {
      list.append(step("miss", "2", "Product not identified", el("span", { text: "No reviewed product name, registration number or product type." })));
    }
    // 3. Evidence.
    if (result.source) {
      const what = result.rule ? "FDA rule for every food supplement" : id.record?.kind === "registration" ? "Registration record" : "Product alert";
      list.append(step(result.state === "match" ? "hit" : result.state === "unknown" ? "miss" : "warn", "3", "Evidence",
        el("span", { text: what + " · " + result.source.title + " · " + dateEn(result.source.date) })));
    } else {
      list.append(step("miss", "3", "Evidence", el("span", { text: result.state === "quiet" ? "Nothing to compare." : "No reviewed record or rule covers this. The checker abstains." })));
    }
  }

  function render(result, fromUser) {
    current = result;
    stopReading();
    const changed = card.dataset.state !== result.state;
    card.dataset.state = result.state;
    $("signIcon").textContent = ICON[result.state];
    $("signTh").textContent = result.titleTh;
    $("signEn").textContent = result.titleEn;
    $("detailTh").textContent = result.state === "idle" ? "" : result.detailTh;
    $("detailEn").textContent = result.detailEn;
    setLink($("sourceLink"), result.source);
    setLink($("alsoLink"), result.alsoSource);
    listen.hidden = !thaiVoice() || result.state === "idle";
    renderTrace(result);
    if (changed) { card.classList.remove("flash"); void card.offsetWidth; card.classList.add("flash"); }
    if (fromUser && window.matchMedia("(max-width: 859px)").matches) card.scrollIntoView({ block: "start", behavior: "smooth" });
  }

  function run(fromUser) {
    const result = check({ said: said.value, label: label.value, lot: lot.value }, notices);
    render(result, fromUser);
    return result;
  }

  async function submitCheck() {
    cancelLookup();
    const controller = new AbortController();
    online = controller;
    const loaded = await loadNotices();
    if (controller.signal.aborted) return;
    const result = run(true);
    card.focus({ preventScroll: true });
    const printed = noticeLabel(label.value, lot.value, notices);
    const query = printed.product || printed.lot;
    if (printed.conflict || !query || result.notice || (loaded && result.identity.record && result.source && !printed.lot && result.state !== "unknown")) return;
    lookup.hidden = false;
    const message = text => el("p", { text });
    const link = (url, title) => el("a", { href: url, target: "_blank", rel: "noopener noreferrer", text: title });
    const status = loaded ? "Searching the Thai FDA Safety Alert catalogue…" : "Local index unavailable. Searching the Thai FDA catalogue…";
    lookup.replaceChildren(message(status));
    const unavailable = () => lookup.replaceChildren(message("The Thai FDA search is unavailable. The online check is incomplete."),
      link(window.NoticeSearch.searchUrl(query), "Retry at the Thai FDA ↗"));
    const timeout = setTimeout(() => {
      if (!controller.signal.aborted) { controller.abort(); unavailable(); }
    }, 15000);
    try {
      const found = await window.NoticeSearch.search(query, { signal: controller.signal });
      if (controller.signal.aborted) return;
      const list = el("ul");
      for (const item of found.notices) list.append(el("li", null, link(item.url, item.title), " · " + item.date));
      const summary = found.notices.length ? "Official notices for review. Compare the medicine, strength and lot in each notice." :
        found.total === 0 ? "The Thai FDA search returned no results. Authenticity is still unverified." :
          "No qualifying counterfeit medicine notices appeared in the results reviewed. Authenticity is still unverified.";
      lookup.replaceChildren(message(summary), list, link(found.url, "View all results at the Thai FDA ↗"));
      if (found.examined < found.total) lookup.append(message("Reviewed the first " + found.examined + " of " + found.total + " FDA search results."));
    } catch {
      if (!controller.signal.aborted) unavailable();
    } finally {
      clearTimeout(timeout);
    }
  }

  // Samples.
  function selectSample(sample, fromUser) {
    clearTimeout(typing);
    cancelLookup();
    activeSample = sample.id;
    said.value = sample.said;
    label.value = sample.label;
    lot.value = "";
    for (const b of $("sampleList").children) {
      if (b.dataset.id === sample.id) b.setAttribute("aria-current", "true"); else b.removeAttribute("aria-current");
    }
    try { history.replaceState(null, "", "?case=" + sample.id + location.hash); } catch (_) { /* file:// */ }
    run(fromUser);
  }
  for (const sample of SAMPLES) {
    const state = check(sample).state;
    const button = el("button", { type: "button", "data-id": sample.id },
      el("span", { class: "sample-dot", "data-state": state, "aria-hidden": "true", text: ICON[state] }), sample.name);
    button.addEventListener("click", () => selectSample(sample, true));
    $("sampleList").append(button);
  }
  const clearSample = () => {
    if (!activeSample) return;
    activeSample = null;
    for (const b of $("sampleList").children) b.removeAttribute("aria-current");
    try { history.replaceState(null, "", location.pathname + location.hash); } catch (_) { /* file:// */ }
  };

  let typing;
  for (const input of [said, label, lot]) {
    input.addEventListener("input", () => { clearSample(); cancelLookup(); clearTimeout(typing); typing = setTimeout(() => run(false), 350); });
  }
  $("checkForm").addEventListener("submit", event => { event.preventDefault(); clearTimeout(typing); void submitCheck(); });
  said.addEventListener("keydown", event => {
    if (event.key === "Enter" && !event.shiftKey && !event.isComposing) { event.preventDefault(); $("checkForm").requestSubmit(); }
  });

  // Thai read-aloud through the browser's own voice.
  let reading = false;
  function thaiVoice() {
    if (!("speechSynthesis" in window)) return null;
    return speechSynthesis.getVoices().find(v => /^th(-|_|$)/i.test(v.lang)) || null;
  }
  function stopReading() {
    if (reading && "speechSynthesis" in window) speechSynthesis.cancel();
    reading = false;
    listen.setAttribute("aria-pressed", "false");
    listen.querySelector("[data-listen-label]").textContent = "ฟังคำอธิบาย";
  }
  listen.addEventListener("click", () => {
    if (reading) { stopReading(); return; }
    const voice = thaiVoice();
    if (!voice || !current) return;
    const text = (current.titleTh + " … " + current.detailTh).replace(/มก\./g, "มิลลิกรัม").replace(/\bmg\b/g, "มิลลิกรัม");
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.voice = voice; utterance.lang = voice.lang; utterance.rate = 0.92;
    utterance.onend = utterance.onerror = () => stopReading();
    speechSynthesis.cancel();
    speechSynthesis.speak(utterance);
    reading = true;
    listen.setAttribute("aria-pressed", "true");
    listen.querySelector("[data-listen-label]").textContent = "หยุดฟัง";
  });
  if ("speechSynthesis" in window) speechSynthesis.addEventListener?.("voiceschanged", () => { if (current) listen.hidden = !thaiVoice() || current.state === "idle"; });

  // Thai voice input.
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  let recognizer = null;
  const micLabel = mic.querySelector("[data-mic-label]");
  function micIdle(message) {
    mic.setAttribute("aria-pressed", "false");
    micLabel.textContent = "พูด";
    mic.setAttribute("aria-label", "Speak in Thai");
    micStatus.textContent = message || "";
    recognizer = null;
  }
  if (!Recognition) {
    mic.disabled = true;
    mic.title = "Voice input needs Chrome, Edge or Safari";
    mic.setAttribute("aria-label", "Voice input is not available in this browser");
  } else {
    mic.setAttribute("aria-label", "Speak in Thai");
    mic.addEventListener("click", () => {
      if (recognizer) { recognizer.stop(); return; }
      recognizer = new Recognition();
      recognizer.lang = "th-TH";
      recognizer.interimResults = true;
      recognizer.continuous = false;
      const before = said.value.trim();
      let finalText = "";
      recognizer.onresult = event => {
        let interim = "";
        finalText = "";
        for (const r of event.results) (r.isFinal ? (finalText += r[0].transcript) : (interim += r[0].transcript));
        said.value = [before, finalText + interim].filter(Boolean).join(" ");
        clearSample();
        cancelLookup();
        run(false);
      };
      recognizer.onerror = event => micIdle(event.error === "not-allowed" || event.error === "service-not-allowed"
        ? "Microphone access was blocked. Allow it in the address bar, or type instead."
        : event.error === "no-speech" ? "No speech heard. Try again closer to the microphone." : "Voice input stopped (" + event.error + "). You can type instead.");
      recognizer.onend = () => { if (recognizer) { micIdle(finalText ? "" : micStatus.textContent); run(true); } };
      try {
        recognizer.start();
        mic.setAttribute("aria-pressed", "true");
        micLabel.textContent = "กำลังฟัง…";
        mic.setAttribute("aria-label", "Stop listening");
        micStatus.textContent = "Listening in Thai. Speak the seller’s words, then pause.";
      } catch (_) { micIdle("Voice input could not start. Type instead."); }
    });
  }

  // Evidence library.
  const claimNames = Object.fromEntries(window.CBB_ENGINE.CLAIMS.map(c => [c.type, c.th]));
  const entries = [
    ...DATA.records.map(r => ({ kind: r.kind, name: r.name, nameTh: r.nameTh, date: r.source.date, th: r.summaryTh, en: r.summaryEn,
      meta: [CATEGORY[r.category][0], ...r.numbers.map(formatNumber), ...r.claims.filter(c => c !== "cureAll").map(c => claimNames[c])],
      source: r.source, sample: SAMPLES.find(s => s.record === r.id) })),
    ...DATA.rules.map(r => ({ kind: "rule", name: "Every food supplement", nameTh: "ผลิตภัณฑ์เสริมอาหารทุกชนิด", date: r.source.date, th: r.detailTh, en: r.detailEn,
      meta: r.claims.filter(c => c !== "cureAll").map(c => claimNames[c]), source: r.source, sample: SAMPLES.find(s => s.rule === r.id) }))
  ].sort((a, b) => b.date.localeCompare(a.date));
  const kindLabel = { alert: "FDA alert", registration: "Registration record", rule: "FDA rule" };

  function renderLibrary() {
    const q = $("librarySearch").value.trim().toLowerCase().replace(/\s+/g, " ");
    const qDigits = q.replace(/[^0-9a-z/]/g, "");
    const shown = entries.filter(e => {
      if (!q) return true;
      const hay = [e.name, e.nameTh, e.th, e.en, ...e.meta, kindLabel[e.kind]].join(" ").toLowerCase();
      return hay.includes(q) || (qDigits.length > 3 && hay.replace(/[^0-9a-z/]/g, "").includes(qDigits));
    });
    const list = $("libraryList");
    list.replaceChildren(...shown.map(e => el("article", { class: "record" },
      el("div", { class: "record-top" }, el("span", { class: "kind", "data-kind": e.kind, text: kindLabel[e.kind] }), el("time", { datetime: e.date, text: dateEn(e.date) })),
      el("h3", null, e.name, el("span", { lang: "th", text: e.nameTh })),
      el("p", { class: "record-th", lang: "th", text: e.th }),
      el("p", { text: e.en }),
      el("div", { class: "record-meta" }, ...e.meta.map(m => chip(m, /[ก-๙]/.test(m) ? "th" : null))),
      el("div", { class: "record-actions" },
        e.sample ? (() => { const b = el("button", { type: "button", text: "Try this case" }); b.addEventListener("click", () => { selectSample(e.sample, false); $("checker").scrollIntoView({ behavior: "smooth" }); }); return b; })() : null,
        el("a", { href: e.source.url, target: "_blank", rel: "noopener", title: e.source.title }, "Official source", el("span", { class: "visually-hidden", text: " (opens in a new tab)" }), (() => { const s = document.createElementNS("http://www.w3.org/2000/svg", "svg"); s.setAttribute("class", "icon"); const u = document.createElementNS("http://www.w3.org/2000/svg", "use"); u.setAttribute("href", "#i-arrow"); s.append(u); return s; })())
      ))));
    if (!shown.length) list.append(el("p", { class: "library-empty", text: "No reviewed record matches “" + $("librarySearch").value + "”. An unmatched product is not evidence that it is safe." }));
  }
  const sourceUrls = new Set([...DATA.records.map(r => r.source.url), ...DATA.rules.flatMap(r => [r.source.url, r.alsoSource?.url].filter(Boolean))]);
  const newest = entries[0].date;
  $("libraryStats").append(
    el("span", { class: "stat" }, el("b", { text: String(DATA.records.length) }), el("span", { text: "Product records" })),
    el("span", { class: "stat" }, el("b", { text: String(DATA.rules.length) }), el("span", { text: "Category rule" + (DATA.rules.length === 1 ? "" : "s") })),
    el("span", { class: "stat" }, el("b", { text: String(sourceUrls.size) }), el("span", { text: "Official sources" })),
    el("span", { class: "stat" }, el("b", { text: dateEn(newest) }), el("span", { text: "Newest" })));
  $("librarySearch").addEventListener("input", renderLibrary);
  renderLibrary();

  // Start from a linked case (?case=planty), otherwise idle.
  const linked = SAMPLES.find(s => s.id === new URLSearchParams(location.search).get("case"));
  if (linked) selectSample(linked, false); else run(false);
  loadNotices().then(loaded => { if (loaded && !online) run(false); });
})();
