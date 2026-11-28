(() => {
  "use strict";
  const preferenceKey = "check-before-buying.language";
  const listeners = new Set();
  const buttons = document.querySelectorAll(".language-switch [data-locale]");
  const translations = [];
  let language = "th";

  // Thai is already rendered in the document. Keep the original copy for the return trip.
  for (const [selector, property, englishAttribute] of [
    ["[data-en]", "textContent", "data-en"],
    ["[data-en-alt]", "alt", "data-en-alt"],
    ["[data-en-aria-label]", "aria-label", "data-en-aria-label"]
  ]) {
    for (const element of document.querySelectorAll(selector)) {
      const th = property === "textContent" ? element.textContent : element.getAttribute(property);
      translations.push({ element, property, th, en: element.getAttribute(englishAttribute) });
    }
  }

  function apply(next) {
    language = next;
    document.documentElement.lang = next;
    for (const entry of translations) {
      if (entry.property === "textContent") entry.element.textContent = entry[next];
      else entry.element.setAttribute(entry.property, entry[next]);
    }
    for (const button of buttons) {
      button.setAttribute("aria-pressed", String(button.dataset.locale === next));
    }
  }

  function set(next) {
    if (next === language || (next !== "th" && next !== "en")) return;
    apply(next);
    try {
      window.localStorage.setItem(preferenceKey, next);
    } catch {
      // The switch also works for this visit when the browser disables storage.
    }
    for (const listener of listeners) listener(next);
  }

  try {
    if (window.localStorage.getItem(preferenceKey) === "en") apply("en");
  } catch {
    // The page starts in Thai when saved preferences are unavailable.
  }

  for (const button of buttons) button.addEventListener("click", () => set(button.dataset.locale));
  window.clipLanguage = {
    get: () => language,
    set,
    onChange(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    }
  };
})();
