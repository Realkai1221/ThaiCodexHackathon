(() => {
  "use strict";
  const container = document.querySelector("[data-service]");
  if (!container) return;
  const kind = container.dataset.service;
  if (kind === "upload" && location.hostname === "realkai1221.github.io") {
    const liveUpload = new URL("https://browser-realm-cindy-defines.trycloudflare.com/upload/");
    const sample = new URLSearchParams(location.search).get("case");
    if (sample) liveUpload.searchParams.set("case", sample);
    location.replace(liveUpload.href);
    return;
  }
  const message = container.querySelector("[role=status]");
  const retry = container.querySelector("button");
  const text = {
    hosted: kind === "upload"
      ? ["ดูคลิปและผลตรวจที่บันทึกไว้ของ Planty Life และซาร่าได้ที่นี่ หากต้องการตรวจคลิปใหม่ ให้เปิดตัววิเคราะห์บนเครื่องของคุณ", "Preview clips here and explore the saved Planty Life and SARA results. To check a new clip, run the local analyzer."]
      : ["ทดลองเลือกภาพหรือวางภาพหน้าจอได้ที่นี่ การตรวจภาพต้องใช้บริการบนเครื่องที่ตั้งค่า API key แล้ว", "Try a sample frame or paste a screenshot here. Image analysis requires the local investigator and a configured API key."],
    checking: ["กำลังเชื่อมต่อบริการบนเครื่อง…", "Connecting to the local service…"],
    ready: ["เชื่อมต่อบริการบนเครื่องแล้ว", "Local service connected."],
    offline: kind === "upload" ? ["ยังดูคลิปตัวอย่างได้ หากต้องการตรวจคลิป ให้เปิด Start-Analyzer.command ในโฟลเดอร์ SureKon แล้วกดตรวจการเชื่อมต่อ", "The local analyzer is offline. To check a clip, open Start-Analyzer.command in the SureKon folder, then select Check connection. You can preview the clip now."] : ["ยังเชื่อมต่อผู้ช่วยตรวจภาพไม่ได้ เปิดบริการแล้วลองอีกครั้ง", "The local investigator is offline. Start the service to investigate an image."],
    key: ["เชื่อมต่อบริการแล้ว แต่ยังไม่ได้ตั้งค่าคีย์สำหรับตรวจภาพ", "Investigator connected. Configure its API key to run an investigation."]
  };
  let state;
  function show(next) {
    state = next;
    message.textContent = text[state][document.documentElement.lang === "en" ? 1 : 0];
    container.dataset.state = state;
    retry.disabled = state === "checking";
  }
  async function ping() {
    show("checking");
    const c = new AbortController();
    const timer = setTimeout(() => c.abort(), 4000);
    try {
      const r = await fetch("/status/" + kind,{cache:"no-store",signal:c.signal});
      if (!r.ok) throw Error();
      const service = await r.json();
      show(service.status !== "ready" ? "offline" : kind === "agent" && !service.key ? "key" : "ready");
    } catch {show("offline");} finally {clearTimeout(timer);}
  }
  if (location.hostname.endsWith(".github.io")) {
    retry.hidden = true;
    container.querySelector("[data-hosted-setup]").hidden = false;
    const form = document.querySelector("form");
    form.querySelector('[type="submit"]').hidden = true;
    form.addEventListener("submit", event => {
      event.preventDefault();
      event.stopImmediatePropagation();
    }, true);
    show("hosted");
    window.clipLanguage?.onChange(() => show("hosted"));
    return;
  }
  retry.addEventListener("click",ping);
  window.clipLanguage?.onChange(()=>show(state));
  ping();
})();
