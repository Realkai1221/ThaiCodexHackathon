(() => {
  "use strict";
  let active;

  function close() {
    if (!active) return;
    active.frame.remove();
    active.panel.hidden = true;
    active.toggle.setAttribute("aria-expanded", "false");
    active.toggle.firstElementChild.hidden = false;
    active.toggle.lastElementChild.hidden = true;
    active = undefined;
  }

  for (const toggle of document.querySelectorAll(".embed-toggle")) {
    toggle.addEventListener("click", () => {
      const wasOpen = active?.toggle === toggle;
      close();
      if (wasOpen) return;
      const panel = document.getElementById(toggle.getAttribute("aria-controls"));
      const screen = panel.querySelector(".embed-screen");
      const url = new URL("https://www.youtube-nocookie.com/embed/" + toggle.dataset.videoId);
      url.search = new URLSearchParams({ start: toggle.dataset.start, end: toggle.dataset.end, autoplay: "1", playsinline: "1" });
      const frame = document.createElement("iframe");
      frame.title = screen.getAttribute("aria-label");
      frame.allow = "autoplay; encrypted-media; picture-in-picture";
      frame.allowFullscreen = true;
      frame.referrerPolicy = "strict-origin-when-cross-origin";
      frame.src = url.href;
      screen.append(frame);
      panel.hidden = false;
      toggle.setAttribute("aria-expanded", "true");
      toggle.firstElementChild.hidden = true;
      toggle.lastElementChild.hidden = false;
      active = { toggle, panel, screen, frame };
    });
  }
  window.clipLanguage.onChange(() => {
    if (active) active.frame.title = active.screen.getAttribute("aria-label");
  });
  for (const button of document.querySelectorAll(".ad-actions [id^='sample-']")) {
    button.addEventListener("click", close);
  }
})();
