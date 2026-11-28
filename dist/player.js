/* Prepared Thai speech and label observations for this prerecorded film.
   The matcher uses only evidence available by the current playback position. */
(() => {
  "use strict";

  const records = {
    planty: {
      name: "Planty Life",
      claim: "treats-joint-disease",
      source: "Anti-Fake News Center / Thai FDA · 24 Nov 2026",
      url: "https://www.antifakenewscenter.com/ผลิตภัณฑ์สุขภาพ/planty-life/"
    },
    sara: {
      name: "SARA",
      registration: "1A 821/43",
      ingredient: "paracetamol",
      strengthMg: 500,
      source: "Thai FDA drug record · 30 Jun 2025",
      url: "https://ndi.fda.moph.go.th/drug_detail/index/?rcno=4300821&rctype=1A&register=MUEgODIxLzQz"
    }
  };

  const scenes = [
    {
      start: 0, end: 16,
      label: { at: 6.7, name: "Planty Life" },
      speech: [
        { start: 0.7, end: 5.61, thai: "สวัสดีค่ะ วันนี้ครีมกระปุกนี้ราคาเก้าสิบเก้าบาทค่ะ", english: "Hello. This jar of cream is 99 baht today." },
        { start: 6.7, end: 10.79, thai: "คนขายบอกว่า ครีมตัวนี้รักษาโรคข้อได้ค่ะ", english: "The seller claims this cream treats joint disease.", claim: "treats-joint-disease" }
      ]
    },
    {
      start: 16, end: 31,
      label: { at: 16, name: "SARA", registration: "1A 821/43" },
      speech: [
        { start: 16.65, end: 18.84, thai: "ชิ้นต่อไปคือยาซาร่าค่ะ", english: "The next product is SARA." },
        { start: 20.4, end: 25.49, thai: "บนฉลากเขียนว่า พาราเซตามอล ห้าร้อยมิลลิกรัมค่ะ", english: "The label says paracetamol, 500 milligrams.", claim: "label-detail", ingredient: "paracetamol", strengthMg: 500 }
      ]
    },
    {
      start: 31, end: 46,
      label: { at: 31, name: null },
      speech: [
        { start: 31.7, end: 35.54, thai: "กระปุกสุดท้ายนี้ มองไม่เห็นชื่อบนฉลากเลยค่ะ", english: "On this last jar, the name on the label is hidden." },
        { start: 37.9, end: 41.84, thai: "คนขายบอกว่าครีมนี้รักษาโรคข้อได้เหมือนกันค่ะ", english: "The seller claims this cream treats joint disease too.", claim: "treats-joint-disease" }
      ]
    }
  ];

  const findings = {
    warning: {
      icon: "⚠", thai: "มีคำเตือนจาก อย.", english: "FDA warning",
      title: "Official warning found",
      description: "The Thai FDA found that Planty Life was recorded as a skin-care body cream and that the joint-disease treatment claim was misleading. Its cosmetic notification was cancelled on 6 July 2026.",
      record: records.planty
    },
    match: {
      icon: "✓", thai: "ข้อมูลบนฉลากตรงกับทะเบียน", english: "Label detail confirmed",
      title: "The label detail matches",
      description: "The SARA record for 1A 821/43 lists paracetamol, 500 mg per tablet. The check covers the stated ingredient and strength only.",
      record: records.sara
    },
    unknown: {
      icon: "?", thai: "ยังยืนยันไม่ได้", english: "Unable to verify",
      title: "A clearer label is needed",
      description: "The claim is audible, but the product name and registration number are hidden. Ask to see the label before deciding."
    },
    uncovered: {
      icon: "?", thai: "ยังยืนยันไม่ได้", english: "Unable to verify",
      title: "This claim is unverified",
      description: "The reviewed records do not cover this claim for the identified product."
    }
  };

  function matchEvidence(label, speech) {
    if (!speech || !speech.claim) return null;
    if (!label || !label.name) return "unknown";
    if (label.name === records.planty.name && speech.claim === records.planty.claim) return "warning";
    const sara = records.sara;
    if (label.name === sara.name && label.registration === sara.registration &&
        speech.claim === "label-detail" && speech.ingredient === sara.ingredient &&
        speech.strengthMg === sara.strengthMg) return "match";
    return "uncovered";
  }

  function atTime(time) {
    const index = scenes.findIndex(scene => time >= scene.start && time < scene.end);
    if (index < 0) return { index, caption: null, speech: null, result: null };
    const scene = scenes[index];
    const caption = scene.speech.find(line => time >= line.start && time < line.end);
    const speech = scene.speech.filter(line => line.claim && time >= line.end).at(-1);
    const label = time >= scene.label.at ? scene.label : null;
    return { index, caption, speech, result: matchEvidence(label, speech) };
  }

  if (typeof module !== "undefined" && module.exports) {
    module.exports = { scenes, records, atTime, matchEvidence };
  }
  if (typeof document === "undefined") return;

  const byId = id => document.getElementById(id);
  const video = byId("streamVideo");
  const seek = byId("seek");
  const monitor = byId("monitorToggle");
  const listen = byId("listenButton");
  const source = byId("sourceLink");
  const banner = byId("alertBanner");
  const card = byId("evidenceCard");
  const status = byId("demoStatus");
  const chapters = Array.from(document.querySelectorAll("[data-chapter]"));
  const audio = new Audio();
  audio.preload = "none";
  let enabled = true;
  let captions = true;
  let started = false;
  let displayed = "";
  let listening = false;
  let resumeAfterReading = false;

  const formatTime = seconds => {
    const n = Math.max(0, Math.floor(seconds || 0));
    return Math.floor(n / 60) + ":" + String(n % 60).padStart(2, "0");
  };
  const thaiCopy = {
  "On": "เปิด",
  "Off": "ปิด",
  "Awaiting playback": "รอเล่นวิดีโอ",
  "Ready to check": "พร้อมตรวจ",
  "Play the Thai sales clip. Findings appear automatically as the presenter speaks.": "เล่นคลิปเพื่อดูผลตามจังหวะคำพูดและภาพที่เตรียมไว้",
  "Monitoring on": "เปิดการตรวจ",
  "Checking the stream": "กำลังดูไลฟ์",
  "The checker waits for an identifiable label and a completed product claim.": "รอฉลากที่ระบุได้และคำกล่าวที่พูดจบแล้ว",
  "Monitoring off": "ปิดการตรวจ",
  "Checking is paused": "หยุดตรวจชั่วคราว",
  "Enable monitoring to see findings during playback.": "เปิดการตรวจเพื่อดูผลระหว่างเล่นคลิป",
  "Playback complete": "เล่นจบแล้ว",
  "Stream complete": "จบไลฟ์",
  "Replay the film or select a chapter to see the checks again.": "เล่นซ้ำหรือเลือกช่วงที่ต้องการดูอีกครั้ง",
  "Playback unavailable": "เล่นวิดีโอไม่ได้",
  "Film unavailable": "วิดีโอไม่พร้อม",
  "Reload the demo to try the video again.": "โหลดหน้าใหม่แล้วลองอีกครั้ง",
  "FDA warning": "คำเตือนจาก อย.",
  "Label detail confirmed": "รายละเอียดบนฉลากตรงทะเบียน",
  "Unable to verify": "ยังยืนยันไม่ได้",
  "Official warning found": "พบคำเตือนจาก อย.",
  "The label detail matches": "ข้อมูลที่ระบุตรงทะเบียน",
  "A clearer label is needed": "ต้องใช้ฉลากที่ชัดขึ้น",
  "This claim is unverified": "ยังยืนยันคำกล่าวนี้ไม่ได้",
  "The Thai FDA found that Planty Life was recorded as a skin-care body cream and that the joint-disease treatment claim was misleading. Its cosmetic notification was cancelled on 6 July 2026.": "อย. ระบุว่า Planty Life เป็นครีมบำรุงผิว คำกล่าวว่ารักษาโรคข้อทำให้เข้าใจผิด เลขจดแจ้งเครื่องสำอางถูกยกเลิกเมื่อ 6 กรกฎาคม 2569",
  "The SARA record for 1A 821/43 lists paracetamol, 500 mg per tablet. The check covers the stated ingredient and strength only.": "ทะเบียนซาร่า 1A 821/43 ระบุพาราเซตามอล 500 มก. ต่อเม็ด ผลนี้ครอบคลุมเฉพาะตัวยาและความแรง",
  "The claim is audible, but the product name and registration number are hidden. Ask to see the label before deciding.": "ได้ยินคำกล่าว แต่ไม่เห็นชื่อและเลขทะเบียน ควรขอดูฉลากให้ชัดก่อนตัดสินใจ",
  "The reviewed records do not cover this claim for the identified product.": "หลักฐานที่ตรวจทานยังไม่ครอบคลุมคำกล่าวนี้สำหรับผลิตภัณฑ์ดังกล่าว"
};
  const setText = (id, value) => {
    if (document.documentElement.lang === "th" && id !== "alertEnglish") value = thaiCopy[value] || value;
    const el = byId(id);
    if (el.textContent !== value) el.textContent = value;
  };
  function notice(message) {
    status.textContent = message;
    status.hidden = !message;
  }
  function showReading(active) {
    listening = active;
    listen.setAttribute("aria-pressed", String(active));
    listen.setAttribute("aria-label", active ? "Stop Thai explanation" : "Listen to the explanation in Thai");
    const label = listen.querySelector("[data-listen-label]");
    if (label) label.textContent = active ? "หยุดฟัง · Stop audio" : "ฟังคำอธิบาย · Listen in Thai";
  }
  function stopReading() {
    resumeAfterReading = false;
    audio.pause();
    showReading(false);
  }
  async function playFilm() {
    try {
      await video.play();
    } catch (error) {
      if (error.name !== "AbortError") notice("Playback could not start. Press play to try again.");
    }
  }
  function togglePlay() {
    stopReading();
    if (video.ended) video.currentTime = 0;
    if (video.paused) void playFilm();
    else video.pause();
  }
  function changeResult(result, speech) {
    if (result === displayed) return;
    stopReading();
    displayed = result;
    const detail = findings[result];
    const state = detail ? (result === "uncovered" ? "unknown" : result) : "idle";
    document.body.dataset.signal = detail ? state : result;
    card.dataset.state = state;
    banner.dataset.state = state;
    banner.hidden = !detail;
    listen.hidden = !detail || result === "uncovered";
    source.hidden = !detail?.record;
    byId("quoteWrap").hidden = !detail;
    if (detail) {
      setText("alertIcon", detail.icon);
      setText("alertThai", detail.thai);
      setText("alertEnglish", detail.english);
      banner.setAttribute("aria-label", detail.thai + " · " + detail.english + ". View evidence.");
      setText("evidenceStatus", detail.english);
      setText("evidenceTitle", detail.title);
      setText("evidenceText", detail.description);
      setText("evidenceQuote", "“" + speech.thai + "”");
      if (detail.record) {
        source.href = detail.record.url;
        source.setAttribute("aria-label", "Open " + detail.record.source + " (opens in a new tab)");
        const sourceText = source.querySelector("[data-source-label]");
        if (sourceText) sourceText.textContent = detail.record.source;
        else source.textContent = detail.record.source + " ↗";
      } else source.removeAttribute("href");
    } else {
      source.removeAttribute("href");
      setText("evidenceQuote", "");
      const copy = {
        ready: ["Awaiting playback", "Ready to check", "Play the Thai sales clip. Findings appear automatically as the presenter speaks."],
        quiet: ["Monitoring on", "Checking the stream", "The checker waits for an identifiable label and a completed product claim."],
        off: ["Monitoring off", "Checking is paused", "Enable monitoring to see findings during playback."],
        ended: ["Playback complete", "Stream complete", "Replay the film or select a chapter to see the checks again."],
        error: ["Playback unavailable", "Film unavailable", "Reload the demo to try the video again."]
      }[result];
      setText("evidenceStatus", copy[0]);
      setText("evidenceTitle", copy[1]);
      setText("evidenceText", copy[2]);
    }
  }

  function render() {
    const time = video.currentTime;
    const duration = Number.isFinite(video.duration) ? video.duration : scenes.at(-1).end;
    const view = atTime(time);
    const playback = video.error ? "error" : video.ended ? "ended" : !video.paused ? "playing" : started ? "paused" : "ready";
    const idle = !enabled ? "off" : playback === "error" ? "error" : video.ended ? "ended" : started ? "quiet" : "ready";
    const result = enabled && started && !video.ended && !video.error && view.result ? view.result : idle;
    changeResult(result, view.speech);
    document.body.dataset.playback = playback;
    document.body.dataset.started = String(started);
    seek.max = String(duration);
    seek.value = String(time);
    seek.style.setProperty("--progress", String(100 * time / duration) + "%");
    seek.setAttribute("aria-valuetext", formatTime(time) + " of " + formatTime(duration));
    setText("currentTime", formatTime(time));
    setText("duration", formatTime(duration));
    const playText = video.ended ? "Replay film" : video.paused ? "Play film" : "Pause film";
    byId("playToggle").setAttribute("aria-label", playText);
    byId("playIcon").toggleAttribute("hidden", !video.paused);
    byId("pauseIcon").toggleAttribute("hidden", video.paused);
    byId("posterPlay").hidden = started || !!video.error;
    byId("muteToggle").setAttribute("aria-pressed", String(video.muted));
    byId("muteToggle").setAttribute("aria-label", video.muted ? "Unmute film" : "Mute film");
    monitor.setAttribute("aria-checked", String(enabled));
    setText("monitorLabel", enabled ? "On" : "Off");
    byId("ccToggle").setAttribute("aria-pressed", String(captions));
    byId("ccToggle").setAttribute("aria-label", captions ? "Hide English subtitles" : "Show English subtitles");
    const subtitle = started && captions && !video.ended && !video.error ? view.caption?.english || "" : "";
    setText("captionText", subtitle);
    byId("captionText").hidden = !subtitle;
    for (const chapter of chapters) {
      if (Number(chapter.dataset.chapter) === view.index && !video.ended) chapter.setAttribute("aria-current", "true");
      else chapter.removeAttribute("aria-current");
    }
  }

  window.clipLanguage?.onChange(() => { displayed = ""; render(); });
  byId("playToggle").addEventListener("click", togglePlay);
  byId("posterPlay").addEventListener("click", togglePlay);
  byId("muteToggle").addEventListener("click", () => { video.muted = !video.muted; render(); });
  byId("ccToggle").addEventListener("click", () => { captions = !captions; render(); });
  monitor.addEventListener("click", () => { enabled = !enabled; render(); });
  banner.addEventListener("click", () => {
    card.focus({ preventScroll: true });
    card.scrollIntoView({ block: "nearest", behavior: "auto" });
  });
  seek.addEventListener("input", () => {
    if (!video.readyState) return;
    stopReading();
    started = true;
    video.currentTime = Number(seek.value);
    render();
  });
  for (const chapter of chapters) {
    chapter.addEventListener("click", () => {
      const target = scenes[Number(chapter.dataset.chapter)].start;
      stopReading();
      started = true;
      video.currentTime = target;
      render();
      void playFilm();
    });
  }
  listen.addEventListener("click", async () => {
    if (listening) {
      const resume = resumeAfterReading;
      stopReading();
      if (resume) void playFilm();
      return;
    }
    if (listen.hidden) return;
    const selected = displayed;
    resumeAfterReading = !video.paused;
    video.pause();
    audio.src = "media/explain-" + selected + ".m4a";
    showReading(true);
    try {
      await audio.play();
    } catch (error) {
      if (error.name !== "AbortError" && listening && selected === displayed) {
        stopReading();
        notice("The Thai explanation could not play. The finding is available on the evidence card.");
      }
    }
  });
  audio.addEventListener("ended", () => {
    const resume = resumeAfterReading;
    stopReading();
    if (resume) void playFilm();
  });
  video.addEventListener("play", () => { stopReading(); started = true; notice(""); render(); });
  video.addEventListener("seeking", () => { stopReading(); render(); });
  video.addEventListener("error", () => { notice("The film could not load. Reload the page to try again."); render(); });
  for (const type of ["loadedmetadata", "durationchange", "timeupdate", "pause", "ended", "seeked", "volumechange"]) {
    video.addEventListener(type, render);
  }
  render();
})();
