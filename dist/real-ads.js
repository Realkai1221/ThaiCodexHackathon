(() => {
  "use strict";

  const header = document.querySelector("body > header");
  function measureHeader() {
    document.documentElement.style.setProperty("--header-height", header.offsetHeight + "px");
  }
  measureHeader();
  if ("ResizeObserver" in window) new ResizeObserver(measureHeader).observe(header);
  else window.addEventListener("resize", measureHeader);

  const videos = document.querySelectorAll("video");
  for (const video of videos) {
    video.addEventListener("play", () => {
      for (const other of videos) if (other !== video && !other.paused) other.pause();
    });
  }

  for (const article of document.querySelectorAll(".ad-card")) {
    const details = article.querySelector("details");
    const button = details.querySelector(".jump");
    const video = article.querySelector("video");
    const quote = details.querySelector("[data-quote]");

    // The visible bilingual summary and the original evidence also work offline.
    // Read the same archived upload response used by the local checker.
    details.addEventListener("toggle", async () => {
      if (!details.open || details.dataset.loaded) return;
      details.dataset.loaded = "loading";
      try {
        const response = await fetch(details.dataset.report, { credentials: "omit" });
        if (!response.ok) throw new Error("Report unavailable");
        const report = await response.json();
        const passage = report.findings?.find(entry => entry.claimReview);
        const comparison = report.screenComparisons?.find(entry => entry.labelText);
        const record = passage || comparison;
        const original = passage?.transcript || comparison?.labelText;
        if (typeof original === "string" && original.trim() && Number.isFinite(record.startMs) && record.startMs >= 0) {
          quote.textContent = original;
          button.dataset.start = String(record.startMs / 1000);
        }
        details.dataset.loaded = "ready";
      } catch {
        delete details.dataset.loaded;
      }
    });

    button.hidden = false;
    button.addEventListener("click", () => {
      video.currentTime = Number(button.dataset.start);
      video.play().catch(() => video.focus());
    });
  }

  const language = window.clipLanguage;
  function updateTitle(locale) {
    document.title = locale === "en" ? "SureKon · Check a Thai health ad" : "ชัวร์ก่อน (SureKon) · ตรวจโฆษณาสุขภาพไทย";
  }
  if (language) {
    updateTitle(language.get());
    language.onChange(updateTitle);
  }
})();
