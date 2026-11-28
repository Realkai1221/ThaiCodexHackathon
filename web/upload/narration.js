(() => {
  "use strict";
  const synth = window.speechSynthesis;
  if (!synth || !window.SpeechSynthesisUtterance) return;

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

  function addTo(card, explanation, range, video) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "listen";
    const notice = document.createElement("span");
    notice.setAttribute("role", "status");
    const showAction = text => {
      button.textContent = text;
      button.setAttribute("aria-label", text + " ช่วง " + range);
    };
    const reset = () => showAction("ฟังคำอธิบาย");
    reset();
    button.addEventListener("click", () => {
      const wasReading = active?.button === button;
      stop();
      notice.textContent = "";
      if (wasReading) return;
      const voice = synth.getVoices().find(item => item.localService && /^th(?:[-_]|$)/i.test(item.lang));
      if (!voice) {
        notice.textContent = "ยังไม่มีเสียงภาษาไทยในเครื่อง กรุณาตรวจสอบการตั้งค่าเสียง";
        return;
      }

      video.pause();
      const text = explanation.replaceAll("อย.", "สำนักงานคณะกรรมการอาหารและยา")
        .replaceAll("มก.", "มิลลิกรัม").replace(/500\s*มิลลิกรัม/g, "ห้าร้อยมิลลิกรัม");
      const utterance = new window.SpeechSynthesisUtterance(text);
      utterance.voice = voice;
      utterance.lang = voice.lang;
      const run = { button, reset, utterance };
      active = run;
      showAction("หยุดฟัง");
      const finish = failed => {
        if (active !== run) return;
        active = undefined;
        reset();
        if (failed) notice.textContent = "อ่านคำอธิบายไม่ได้ กรุณาลองอีกครั้ง";
      };
      utterance.onend = () => finish(false);
      utterance.onerror = () => finish(true);
      try { synth.speak(utterance); } catch { finish(true); }
    });
    card.append(button, notice);
  }

  window.clipNarration = { addTo, stop };
})();
