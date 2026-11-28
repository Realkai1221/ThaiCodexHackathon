/* UI for the public claim checker. The decision logic lives in claim-engine.js. */
(() => {
  "use strict";
  const { check, CATEGORY } = window.CBB_ENGINE;
  const DATA = window.CBB_DATA;
  const $ = id => document.getElementById(id);

  const t = (thai, english) => document.documentElement.lang === "th" ? thai : english;
  const sourceTitle = source => t(source.titleTh, source.title);

  // Products and numbers come from the cited FDA notices; sentences are recreations.
  const SAMPLES = [
    { id: "planty", name: "Planty Life", said: "ครีมนี้ใช้รักษาข้ออักเสบได้ค่ะ", label: "Planty Life", record: "planty-life" },
    { id: "sara", name: "SARA 1A 821/43", said: "บนฉลากเขียนว่า พาราเซตามอล 500 มิลลิกรัมค่ะ", label: "ซาร่า 1A 821/43", record: "sara-500" },
    { id: "sara-wrong", name: "SARA, wrong strength", nameTh: "ซาร่า · ความแรงไม่ตรง", said: "ยาซาร่าตัวนี้ พาราเซตามอล 1000 มิลลิกรัมค่ะ", label: "ซาร่า 1A 821/43" },
    { id: "ya-phi-bok", name: "“Ya Phi Bok” capsules", nameTh: "แคปซูลยาผีบอก", said: "สูตรลับจากสิ่งศักดิ์สิทธิ์ รักษาได้ครอบจักรวาลค่ะ", label: "แคปซูล เลข อย. 39-1-05865-5-0141", record: "ya-phi-bok" },
    { id: "black-magic", name: "Black Magic Plus", said: "กลูต้าตัวนี้ กินแล้วขาวจริงค่ะ", label: "แบล็ค เมจิก พลัส", record: "black-magic-plus" },
    { id: "any-supplement", name: "Any supplement · diabetes", nameTh: "อาหารเสริม · เบาหวาน", said: "กินทุกวัน รักษาเบาหวานให้หายขาด ปลอดภัย 100%", label: "อาหารเสริมสมุนไพร", rule: "supplement-claims" },
    { id: "hidden", name: "Hidden label", nameTh: "ไม่เห็นฉลาก", said: "ครีมนี้รักษาโรคข้อได้ค่ะ", label: "" },
    { id: "negated", name: "Negated claim", nameTh: "ประโยคปฏิเสธ", said: "ครีมนี้ไม่ได้รักษาโรคข้อนะคะ", label: "" },
    { id: "price", name: "Price only", nameTh: "แจ้งราคาเท่านั้น", said: "วันนี้ราคาเก้าสิบเก้าบาทค่ะ", label: "" }
  ];
  const ICON = { warning: "!", concern: "!", mismatch: "!", match: "✓", unknown: "?", quiet: "–", idle: "·" };

  const said = $("said"), label = $("label"), card = $("resultCard");
  const listen = $("listenButton"), mic = $("micButton"), micStatus = $("micStatus");
  let current = null;
  let activeSample = null;

  const formatDate = iso => new Date(iso + "T00:00:00Z").toLocaleDateString(t("th-TH", "en-GB"), { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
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
    link.querySelector("[data-source-label]").textContent = sourceTitle(source).split(" · ")[0] + " · " + formatDate(source.date);
    link.setAttribute("aria-label", sourceTitle(source) + ", " + formatDate(source.date) + t(" (เปิดในแท็บใหม่)", " (opens in a new tab)"));
    link.title = sourceTitle(source);
  }

  // The FDA detail pages could not be reached from Thailand during verification.
  // Use the official registration search without sending anything the user typed.
  const drugSearchUrl = "https://pertento.fda.moph.go.th/FDA_SEARCH_DRUG/SEARCH_DRUG/frm_search_drug.aspx";
  const drugLink = el("a", { id: "drugLookupLink", target: "_blank", rel: "noopener noreferrer", "aria-describedby": "drugLookupNote" });
  const copyLabel = el("span");
  const copyNumber = el("bdi", { dir: "ltr" });
  const copyButton = el("button", { id: "copyDrugNumber", type: "button" }, copyLabel, " ", copyNumber);
  const drugNote = el("p", { id: "drugLookupNote", class: "detail-en" });
  const drugLookup = el("div", { hidden: true }, el("div", { class: "result-actions" }, drugLink, copyButton), drugNote);
  card.append(drugLookup);

  function renderDrugLookup(number) {
    const registration = number?.kind === "drug" ? number.canonical : "";
    drugLookup.hidden = !registration;
    copyNumber.textContent = registration;
    if (!registration) { drugLink.removeAttribute("href"); return; }
    drugLink.href = drugSearchUrl;
    drugLink.textContent = t("ตรวจเลขทะเบียนนี้ที่เว็บไซต์ อย. ↗", "Check this number on the Thai FDA site ↗");
    drugLink.setAttribute("aria-label", drugLink.textContent + t(" (เปิดในแท็บใหม่)", " (opens in a new tab)"));
    copyLabel.textContent = t("คัดลอก", "Copy");
    drugNote.textContent = t("คัดลอกเลขแล้ววางในช่องเลขทะเบียนตำรับยาบนเว็บไซต์ อย. เพื่อเทียบชื่อ ตัวยา และสถานะทะเบียน",
      "Paste the number into the Thai FDA registration search. Compare the name, ingredient and registration status yourself.");
  }

  copyButton.addEventListener("click", async () => {
    const registration = copyNumber.textContent;
    try {
      await navigator.clipboard.writeText(registration);
      if (copyNumber.textContent === registration) copyLabel.textContent = t("คัดลอกแล้ว", "Copied");
    } catch {
      if (copyNumber.textContent !== registration) return;
      const range = document.createRange();
      range.selectNodeContents(copyNumber);
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      drugNote.textContent = t("เลือกเลขทะเบียนไว้แล้ว ใช้คำสั่งคัดลอกแล้วนำไปค้นหาที่เว็บไซต์ อย.",
        "The registration number is selected. Use Copy, then paste it into the Thai FDA search.");
    }
  });

  function step(tone, mark, title, ...body) {
    return el("li", null, el("span", { class: "trace-mark", "data-tone": tone, "aria-hidden": "true", text: mark }),
      el("span", { class: "trace-copy" }, el("b", { text: title }), ...body));
  }
  function chip(text, lang) { return el("span", { class: "chip", lang, text }); }

  function renderTrace(result) {
    const list = $("traceList");
    const claimTitle = t("คำกล่าวที่พบ", "Claim heard");
    list.replaceChildren();
    if (result.state === "idle") {
      list.append(step("", "1", t("คำกล่าว", "Claim"), el("span", { text: t("รอข้อความจากผู้ขาย", "Waiting for what the seller said.") })));
      return;
    }
    // 1. Claim heard.
    const heard = result.heard;
    if (result.reason && heard.length) {
      list.append(step("miss", "1", t("พบข้อความที่ไม่ใช่การกล่าวอ้าง", "Claim heard, not counted"),
        el("span", null, ...heard.map(c => chip(t(c.th, c.en)))),
        el("span", { text: { negation: t("ผู้พูดปฏิเสธว่า ", "Negated by "), question: t("เป็นคำถาม ", "Asked as a question: "), report: t("เป็นการรายงานคำเตือน ", "Reports a warning: ") }[result.reason.kind] }, el("q", { lang: "th", text: result.reason.text }))));
    } else if (result.claims.length || result.label) {
      list.append(step("hit", "1", claimTitle,
        el("span", null, ...result.claims.map(c => chip(t(c.th, c.en))),
          result.label ? chip(t("ฉลาก", "Label") + " · " + result.label.ingredient + " " + result.label.strengthMg + " mg") : null),
        el("q", { lang: "th", text: (result.claims[0] || result.label).text })));
    } else {
      list.append(step("", "1", claimTitle, el("span", { text: result.reason ? t(result.detailTh, result.detailEn) : t("ไม่พบคำกล่าวอ้างด้านสุขภาพหรือข้อมูลบนฉลาก", "No health claim or label detail.") })));
    }
    // 2. Product.
    const id = result.identity;
    const cat = id.category ? CATEGORY[id.category] : null;
    if (id.record) {
      list.append(step("hit", "2", t("พบข้อมูลผลิตภัณฑ์", "Product identified"),
        el("span", { text: t(id.record.nameTh, id.record.name) + " · " + (id.by === "number" ? t("ตรงกับเลขบนฉลาก", "Matched by the number on the label") : t("ตรงกับชื่อ", "Matched by name")) }),
        cat ? el("span", null, chip(t(...cat))) : null));
    } else if (id.number) {
      const shape = { food: t("มีรูปแบบเลขสารบบอาหาร 13 หลัก สำหรับอาหารหรือผลิตภัณฑ์เสริมอาหาร", "has the 13-digit pattern of a Thai food serial number for food or supplements."),
        drug: t("มีรูปแบบเลขทะเบียนยา", "has the pattern of a Thai drug registration number."), plain13: t("มี 13 หลัก ยังระบุประเภทไม่ได้", "has 13 digits. Its type is undetermined.") }[id.number.kind];
      list.append(step(id.number.kind === "plain13" ? "miss" : "hit", "2", t("เลขบนฉลาก", "Number on the label"),
        el("span", null, chip(id.number.text), " " + shape + t(" ยังไม่พบในข้อมูลที่ตรวจทานแล้ว ตรวจสอบเลขได้ที่ fda.moph.go.th หรือ LINE @FDAThai", " It is not in the reviewed records. Confirm it at fda.moph.go.th or LINE @FDAThai."))));
    } else if (id.category) {
      list.append(step("hit", "2", t("ประเภทผลิตภัณฑ์", "Product type"), el("span", null, chip(t(...cat)), t(" ตามที่ระบุในข้อความ ยังระบุยี่ห้อไม่ได้", " described in the text. Brand not identified."))));
    } else {
      list.append(step("miss", "2", t("ยังระบุผลิตภัณฑ์ไม่ได้", "Product not identified"), el("span", { text: t("ไม่พบชื่อผลิตภัณฑ์ เลขทะเบียน หรือประเภทผลิตภัณฑ์ที่ระบุได้", "No reviewed product name, registration number or product type.") })));
    }
    // 3. Evidence.
    if (result.source) {
      const what = result.rule ? t("หลักเกณฑ์ อย. สำหรับอาหารเสริมทุกชนิด", "FDA rule for every food supplement") : id.record?.kind === "registration" ? t("ข้อมูลทะเบียน", "Registration record") : t("ประกาศเตือนผลิตภัณฑ์", "Product alert");
      list.append(step(result.state === "match" ? "hit" : result.state === "unknown" ? "miss" : "warn", "3", t("หลักฐาน", "Evidence"),
        el("span", { text: what + " · " + sourceTitle(result.source) + " · " + formatDate(result.source.date) })));
    } else {
      list.append(step("miss", "3", t("หลักฐาน", "Evidence"), el("span", { text: result.state === "quiet" ? t("ไม่มีคำกล่าวให้เปรียบเทียบ", "Nothing to compare.") : t("ยังไม่มีข้อมูลหรือหลักเกณฑ์ที่ตรวจทานแล้วสำหรับกรณีนี้", "No reviewed record or rule covers this. The checker abstains.") })));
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
    $("detailTh").textContent = result.detailTh;
    $("detailEn").textContent = result.detailEn;
    setLink($("sourceLink"), result.source);
    setLink($("alsoLink"), result.alsoSource);
    renderDrugLookup(result.identity.number);
    listen.hidden = !thaiVoice() || result.state === "idle";
    renderTrace(result);
    if (changed) { card.classList.remove("flash"); void card.offsetWidth; card.classList.add("flash"); }
    if (fromUser && window.matchMedia("(max-width: 859px)").matches) card.scrollIntoView({ block: "start", behavior: "smooth" });
  }

  function run(fromUser) { render(check({ said: said.value, label: label.value }), fromUser); }

  // Samples.
  function setCaseUrl(sampleId, hash) {
    try {
      const url = new URL(location.href);
      if (sampleId) url.searchParams.set("case", sampleId);
      else url.searchParams.delete("case");
      if (hash) url.hash = hash;
      history.replaceState(history.state, "", url);
    } catch (_) { /* file:// */ }
  }

  function selectSample(sample, fromUser, hash) {
    activeSample = sample.id;
    said.value = sample.said;
    label.value = sample.label;
    for (const b of $("sampleList").children) {
      if (b.dataset.id === sample.id) b.setAttribute("aria-current", "true"); else b.removeAttribute("aria-current");
    }
    setCaseUrl(sample.id, hash);
    run(fromUser);
  }
  for (const sample of SAMPLES) {
    const state = check(sample).state;
    const button = el("button", { type: "button", "data-id": sample.id },
      el("span", { class: "sample-dot", "data-state": state, "aria-hidden": "true", text: ICON[state] }), el("span", { class: "sample-name", text: t(sample.nameTh || sample.name, sample.name) }));
    button.addEventListener("click", () => selectSample(sample, true, "#checker"));
    $("sampleList").append(button);
  }
  const clearSample = () => {
    if (!activeSample) return;
    activeSample = null;
    for (const b of $("sampleList").children) b.removeAttribute("aria-current");
    setCaseUrl(null);
  };

  let typing;
  for (const input of [said, label]) {
    input.addEventListener("input", () => { clearSample(); clearTimeout(typing); typing = setTimeout(() => run(false), 350); });
  }
  $("checkForm").addEventListener("submit", event => { event.preventDefault(); clearTimeout(typing); run(true); card.focus({ preventScroll: true }); });
  said.addEventListener("keydown", event => {
    if (event.key === "Enter" && !event.shiftKey && !event.isComposing) { event.preventDefault(); $("checkForm").requestSubmit(); }
  });

  // Thai read-aloud through the browser's own voice.
  let reading = false;
  function thaiVoice() {
    if (!("speechSynthesis" in window)) return null;
    return speechSynthesis.getVoices().find(v => /^th(-|_|$)/i.test(v.lang)) || null;
  }
  function updateListenLabel() {
    const text = listen.querySelector("[data-listen-label]");
    text.lang = document.documentElement.lang;
    text.textContent = reading ? t("หยุดฟัง", "Stop reading") : t("ฟังคำอธิบาย", "Listen in Thai");
  }
  function stopReading() {
    if (reading && "speechSynthesis" in window) speechSynthesis.cancel();
    reading = false;
    listen.setAttribute("aria-pressed", "false");
    updateListenLabel();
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
    updateListenLabel();
  });
  if ("speechSynthesis" in window) speechSynthesis.addEventListener?.("voiceschanged", () => { if (current) listen.hidden = !thaiVoice() || current.state === "idle"; });

  // Thai voice input.
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  let recognizer = null;
  const micLabel = mic.querySelector("[data-mic-label]");
  let micMessage = [];
  function updateMic() {
    micLabel.lang = document.documentElement.lang;
    micLabel.textContent = recognizer ? t("กำลังฟัง…", "Listening…") : t("พูด", "Speak");
    const action = recognizer ? t("หยุดฟัง", "Stop listening") : t("พูดภาษาไทย", "Speak in Thai");
    mic.setAttribute("aria-label", Recognition ? action : t("เบราว์เซอร์นี้ไม่รองรับการพูด", "Voice input is not available in this browser"));
    mic.setAttribute("aria-pressed", String(Boolean(recognizer)));
    micStatus.textContent = t(...micMessage) || "";
    if (!Recognition) mic.title = t("ใช้เสียงได้ใน Chrome, Edge หรือ Safari", "Voice input needs Chrome, Edge or Safari");
  }
  function micIdle(message = []) {
    recognizer = null;
    micMessage = message;
    updateMic();
  }
  mic.disabled = !Recognition;
  updateMic();
  if (Recognition) {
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
        run(false);
      };
      recognizer.onerror = event => micIdle(event.error === "not-allowed" || event.error === "service-not-allowed"
        ? ["ยังไม่ได้อนุญาตใช้ไมโครโฟน อนุญาตจากแถบที่อยู่หรือพิมพ์ข้อความได้", "Microphone access was blocked. Allow it in the address bar, or type instead."]
        : event.error === "no-speech" ? ["ไม่ได้ยินเสียง ลองพูดใกล้ไมโครโฟนอีกครั้ง", "No speech heard. Try again closer to the microphone."] : ["การรับเสียงหยุดลง คุณสามารถพิมพ์แทนได้", "Voice input stopped (" + event.error + "). You can type instead."]);
      recognizer.onend = () => { if (recognizer) { micIdle(); run(true); } };
      try {
        recognizer.start();
        micMessage = ["กำลังฟังภาษาไทย พูดคำที่ผู้ขายกล่าวแล้วเว้นจังหวะ", "Listening in Thai. Speak the seller’s words, then pause."];
        updateMic();
      } catch (_) { micIdle(["เริ่มรับเสียงไม่ได้ คุณสามารถพิมพ์แทนได้", "Voice input could not start. Type instead."]); }
    });
  }

  // Evidence library.
  const claimNames = Object.fromEntries(window.CBB_ENGINE.CLAIMS.map(c => [c.type, [c.th, c.en]]));
  const entries = [
    ...DATA.records.map(r => ({ kind: r.kind, name: r.name, nameTh: r.nameTh, date: r.source.date, th: r.summaryTh, en: r.summaryEn,
      meta: [CATEGORY[r.category], ...r.numbers.map(n => [formatNumber(n), formatNumber(n)]), ...r.claims.filter(c => c !== "cureAll").map(c => claimNames[c])],
      source: r.source, sample: SAMPLES.find(s => s.record === r.id) })),
    ...DATA.rules.map(r => ({ kind: "rule", name: "Every food supplement", nameTh: "ผลิตภัณฑ์เสริมอาหารทุกชนิด", date: r.source.date, th: r.detailTh, en: r.detailEn,
      meta: r.claims.filter(c => c !== "cureAll").map(c => claimNames[c]), source: r.source, sample: SAMPLES.find(s => s.rule === r.id) }))
  ].sort((a, b) => b.date.localeCompare(a.date));
  const kindLabel = { alert: ["ประกาศเตือน อย.", "FDA alert"], registration: ["ข้อมูลทะเบียน", "Registration record"], rule: ["หลักเกณฑ์ อย.", "FDA rule"] };

  function renderLibrary() {
    const q = $("librarySearch").value.trim().toLowerCase().replace(/\s+/g, " ");
    const qDigits = q.replace(/[^0-9a-z/]/g, "");
    const shown = entries.filter(e => {
      if (!q) return true;
      const hay = [e.name, e.nameTh, e.th, e.en, ...e.meta.flat(), ...kindLabel[e.kind]].join(" ").toLowerCase();
      return hay.includes(q) || (qDigits.length > 3 && hay.replace(/[^0-9a-z/]/g, "").includes(qDigits));
    });
    const list = $("libraryList");
    list.replaceChildren(...shown.map(e => el("article", { class: "record" },
      el("div", { class: "record-top" }, el("span", { class: "kind", "data-kind": e.kind, text: t(...kindLabel[e.kind]) }), el("time", { datetime: e.date, text: formatDate(e.date) })),
      el("h3", null, t(e.nameTh, e.name), el("span", { lang: t("en", "th"), text: t(e.name, e.nameTh) })),
      el("p", { class: "record-th", lang: "th", text: e.th }),
      el("p", { lang: "en", text: e.en }),
      el("div", { class: "record-meta" }, ...e.meta.map(m => chip(t(...m)))),
      el("div", { class: "record-actions" },
        e.sample ? (() => { const b = el("button", { type: "button", text: t("ลองกรณีนี้", "Try this case") }); b.addEventListener("click", () => { selectSample(e.sample, false, "#checker"); $("checker").scrollIntoView({ behavior: "smooth" }); }); return b; })() : null,
        el("a", { href: e.source.url, target: "_blank", rel: "noopener", title: sourceTitle(e.source) }, t("แหล่งข้อมูลทางการ", "Official source"), el("span", { class: "visually-hidden", text: t(" (เปิดในแท็บใหม่)", " (opens in a new tab)") }), (() => { const s = document.createElementNS("http://www.w3.org/2000/svg", "svg"); s.setAttribute("class", "icon"); const u = document.createElementNS("http://www.w3.org/2000/svg", "use"); u.setAttribute("href", "#i-arrow"); s.append(u); return s; })())
      ))));
    if (!shown.length) list.append(el("p", { class: "library-empty", text: t("ไม่พบข้อมูลที่ตรวจทานแล้วสำหรับ “" + $("librarySearch").value + "” จึงยังยืนยันความปลอดภัยไม่ได้", "No reviewed record matches “" + $("librarySearch").value + "”. An unmatched product is not evidence that it is safe.") }));
  }
  const sourceUrls = new Set([...DATA.records.map(r => r.source.url), ...DATA.rules.flatMap(r => [r.source.url, r.alsoSource?.url].filter(Boolean))]);
  const newest = entries[0].date;
  function renderStats() {
    const stats = [
      [DATA.records.length, t("รายการผลิตภัณฑ์", "Product records")],
      [DATA.rules.length, t("หลักเกณฑ์", DATA.rules.length === 1 ? "Category rule" : "Category rules")],
      [sourceUrls.size, t("แหล่งข้อมูลทางการ", "Official sources")],
      [formatDate(newest), t("ข้อมูลล่าสุด", "Newest")]
    ];
    $("libraryStats").replaceChildren(...stats.map(([value, title]) =>
      el("span", { class: "stat" }, el("b", { text: String(value) }), el("span", { text: title }))));
  }
  renderStats();
  $("librarySearch").addEventListener("input", renderLibrary);
  renderLibrary();

  // Start from a linked case (?case=planty), otherwise idle.
  const linked = SAMPLES.find(s => s.id === new URLSearchParams(location.search).get("case"));
  if (linked) {
    const needsAnchor = !location.hash;
    selectSample(linked, false, needsAnchor ? "#checker" : null);
    if (needsAnchor) $("checker").scrollIntoView();
  } else {
    run(false);
  }

  window.clipLanguage?.onChange(() => {
    for (const button of $("sampleList").children) {
      const sample = SAMPLES.find(item => item.id === button.dataset.id);
      button.querySelector(".sample-name").textContent = t(sample.nameTh || sample.name, sample.name);
    }
    renderStats();
    renderLibrary();
    renderTrace(current);
    setLink($("sourceLink"), current.source);
    setLink($("alsoLink"), current.alsoSource);
    renderDrugLookup(current.identity.number);
    updateMic();
    updateListenLabel();
  });
})();
