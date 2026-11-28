(() => {
  "use strict";
  const dateFormat = new Intl.DateTimeFormat("th-TH", {
    calendar: "buddhist", day: "numeric", month: "long", year: "numeric", timeZone: "UTC"
  });

  function sourceUrl(value) {
    try {
      const url = new URL(value);
      const host = url.hostname;
      if (url.protocol === "https:" && !url.username && !url.password &&
          (host === "fda.moph.go.th" || host.endsWith(".fda.moph.go.th") ||
           host === "antifakenewscenter.com" || host === "www.antifakenewscenter.com")) return url.href;
    } catch { /* A finding can have no source. */ }
    return null;
  }

  function sourceLabel(source) {
    const date = new Date(source.date + "T00:00:00Z");
    const title = source.titleTh || source.title;
    return [title, Number.isNaN(date.getTime()) ? "" : dateFormat.format(date)].filter(Boolean).join(" · ") + " ↗";
  }

  function speechText(text) {
    return text.replaceAll("อย.", "สำนักงานคณะกรรมการอาหารและยา").replaceAll("มก.", "มิลลิกรัม")
      .replace(/500\s*มิลลิกรัม/g, "ห้าร้อยมิลลิกรัม");
  }

  globalThis.checkBeforeBuyingCopy = { sourceUrl, sourceLabel, speechText };
})();
