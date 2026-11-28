(() => {
  "use strict";
  const synth = window.speechSynthesis;
  if (!synth || !window.SpeechSynthesisUtterance) return;

  const messages = {
    th: {
      listen: "ฟังคำอธิบาย",
      stop: "หยุดฟัง",
      range: "ช่วง",
      missingVoice: "ยังไม่มีเสียงภาษาไทยในเครื่อง กรุณาตรวจสอบการตั้งค่าเสียง",
      failed: "อ่านคำอธิบายไม่ได้ กรุณาลองอีกครั้ง"
    },
    en: {
      listen: "Listen to explanation",
      stop: "Stop reading",
      range: "for clip segment",
      missingVoice: "No English voice is available on this device. Check your device’s speech settings.",
      failed: "The explanation could not be read aloud. Please try again."
    }
  };

  let active;
  // Some browsers only discover installed voices after this first query.
  synth.getVoices();

  function stop() {
    if (!active) return;
    const previous = active;
    active = undefined;
    previous.reset();
    synth.cancel();
  }

  function addTo(card, explanation, range, video, locale = "th") {
    const language = locale === "en" ? "en" : "th";
    const copy = messages[language];
    const button = document.createElement("button");
    button.type = "button";
    button.className = "listen";
    const notice = document.createElement("span");
    notice.setAttribute("role", "status");
    const showAction = text => {
      button.textContent = text;
      button.setAttribute("aria-label", [text, copy.range, range].join(" "));
    };
    const reset = () => showAction(copy.listen);
    reset();
    button.addEventListener("click", () => {
      const wasReading = active?.button === button;
      stop();
      notice.textContent = "";
      if (wasReading) return;
      const voice = synth.getVoices().find(item =>
        item.localService && item.lang.split(/[-_]/, 1)[0].toLowerCase() === language);
      if (!voice) {
        notice.textContent = copy.missingVoice;
        return;
      }

      video.pause();
      const text = language === "th"
        ? explanation.replaceAll("อย.", "สำนักงานคณะกรรมการอาหารและยา")
          .replaceAll("มก.", "มิลลิกรัม").replace(/500\s*มิลลิกรัม/g, "ห้าร้อยมิลลิกรัม")
        : explanation;
      const utterance = new window.SpeechSynthesisUtterance(text);
      utterance.voice = voice;
      utterance.lang = voice.lang;
      const run = { button, reset, utterance };
      active = run;
      showAction(copy.stop);
      const finish = failed => {
        if (active !== run) return;
        active = undefined;
        reset();
        if (failed) notice.textContent = copy.failed;
      };
      utterance.onend = () => finish(false);
      utterance.onerror = () => finish(true);
      try { synth.speak(utterance); } catch { finish(true); }
    });
    card.append(button, notice);
  }

  window.clipNarration = { addTo, stop };
})();
