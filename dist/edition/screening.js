(() => {
  "use strict";

  const all = selector => Array.from(document.querySelectorAll(selector));
  const cues = all("[data-cue]");
  const frames = all(".cell");
  const desk = document.querySelector(".screening-desk");
  const movie = document.querySelector("#screening-room");
  const player = movie.querySelector("video");
  const feature = document.querySelector("[data-feature]");
  const filmTitle = document.querySelector(".film-caption > span:first-child");
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  let currentCue = 0;

  function chooseCue(index) {
    currentCue = index;
    desk.style.setProperty("--cue", index);
    cues.forEach((cue, i) => cue.setAttribute("aria-pressed", String(index === i)));
    frames.forEach((frame, i) => frame.setAttribute("aria-hidden", String(index !== i)));
    const movieUrl = new URL(feature.href);
    movieUrl.hash = index === 0 ? "" : "t=" + cues[index].dataset.time;
    feature.href = movieUrl.href;
  }

  function arrowIndex(event, index, count) {
    switch (event.key) {
      case "ArrowDown": case "ArrowRight": return (index + 1) % count;
      case "ArrowUp": case "ArrowLeft": return (index + count - 1) % count;
      case "Home": return 0;
      case "End": return count - 1;
      default: return null;
    }
  }
  function handleArrows(items) {
    items.forEach((item, index) => item.addEventListener("keydown", event => {
      const next = arrowIndex(event, index, items.length);
      if (next === null) return;
      event.preventDefault();
      items[next].focus();
      items[next].click();
    }));
  }
  cues.forEach((cue, index) => cue.addEventListener("click", () => chooseCue(index)));
  handleArrows(cues);

  const caseLinks = all("[data-case]");
  const files = all(".file");
  function selectFile(id, animate = false) {
    files.forEach(file => {
      const selected = file.id === id;
      if (selected && file.hidden && animate && !reduced.matches) {
        file.animate([{ opacity: .55, transform: "translateY(5px)" }, { opacity: 1, transform: "none" }], {duration: 220, easing: "ease-out"});
      }
      file.hidden = !selected;
    });
    caseLinks.forEach(link => link.setAttribute("aria-current", String(link.dataset.case === id)));
  }
  function followFragment() {
    const id = location.hash.slice(1);
    const target = document.getElementById(id);
    const selected = files.find(file => file.id === id);
    if (selected) selectFile(id);
    if (!target) return;
    let parent = target;
    let opened = false;
    while (parent) {
      if (parent.matches("details") && !parent.open) {parent.open = true; opened = true;}
      parent = parent.parentElement;
    }
    if (selected || opened) requestAnimationFrame(() => target.scrollIntoView({block:"start"}));
  }
  selectFile(files.find(file => "#" + file.id === location.hash)?.id || "planty");
  followFragment();
  window.addEventListener("hashchange",followFragment);
  window.addEventListener("popstate",() => {
    if (!files.some(file => "#" + file.id === location.hash)) selectFile("planty");
    followFragment();
  });
  caseLinks.forEach(link => link.addEventListener("click", event => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    selectFile(link.dataset.case, true);
    if (location.hash !== link.hash) history.pushState(null, "", link.hash);
  }));
  handleArrows(caseLinks);
  document.addEventListener("click", event => {
    const link = event.target.closest("a[href]");
    if (link && link.origin === location.origin && link.pathname === location.pathname && link.hash && link.hash === location.hash) followFragment();
  });

  // Use the evidence window recorded by the analyzer when replaying a checked passage.
  for (const disclosure of all("[data-saved-report]")) {
    disclosure.addEventListener("toggle", async () => {
      if (!disclosure.open || disclosure.dataset.loading) return;
      disclosure.dataset.loading = "true";
      try {
        const response = await fetch(disclosure.dataset.savedReport);
        if (!response.ok) throw new Error("Missing report");
        const report = await response.json();
        const speech = report.findings?.find(row => row.claimReview);
        const label = report.screenComparisons?.find(row => row.labelText);
        const entry = speech || label;
        const quote = speech?.transcript || label?.labelText;
        if (quote && Number.isFinite(entry?.startMs)) {
          disclosure.querySelector("[data-quote]").textContent = quote.trim();
          disclosure.querySelector("[data-passage]").dataset.start = String(entry.startMs / 1000);
          // The inline English gloss translates only the original short excerpt.
          const gloss = disclosure.querySelector(".gloss");
          if (gloss) gloss.hidden = true;
        }
      } catch { delete disclosure.dataset.loading; }
    });
  }

  const error = movie.querySelector(".media-error");
  const title = movie.querySelector("#movie-name");
  const close = movie.querySelector("#close-room");
  let opener;
  let pendingStart = 0;
  function updateMovieTitle() {
    title.textContent = opener?.hasAttribute("data-feature") ? filmTitle.textContent : opener?.dataset.caption || "SureKon";
  }
  window.clipLanguage?.onChange(updateMovieTitle);
  for (const link of all("[data-movie]")) {
    link.addEventListener("click", event => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || !movie.showModal) return;
      event.preventDefault();
      opener = link;
      pendingStart = Number(link.hasAttribute("data-feature") ? cues[currentCue].dataset.time : link.dataset.start || 0);
      const src = new URL(link.href);
      src.hash = "";
      updateMovieTitle();
      error.hidden = true;
      error.querySelector("a").href = link.href;
      player.src = src.href;
      movie.showModal();
      close.focus();
      player.play().catch(() => {});
    });
  }
  player.addEventListener("loadedmetadata",() => {
    if (pendingStart > 0 && Number.isFinite(player.duration)) player.currentTime = Math.min(pendingStart, player.duration);
  });
  player.addEventListener("error",() => { if (movie.open && player.hasAttribute("src")) error.hidden = false; });
  document.addEventListener("play", event => {
    if (event.target.tagName === "VIDEO") for (const video of all("video")) if (video !== event.target && !video.paused) video.pause();
  }, true);
  for (const group of all(".more-recordings, .live-test")) {
    group.addEventListener("toggle", () => {
      if (!group.open) group.querySelectorAll("video").forEach(video => video.pause());
    });
  }
  close.addEventListener("click", () => movie.close());
  movie.addEventListener("click", event => {
    if (event.target !== movie) return;
    const box = movie.getBoundingClientRect();
    if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) movie.close();
  });
  movie.addEventListener("close", () => {
    player.pause(); player.removeAttribute("src"); player.load();
    opener?.focus({preventScroll:true});
  });
})();
