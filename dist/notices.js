(() => {
  "use strict";
  const field = document.getElementById("query");
  const count = document.getElementById("noticeCount");
  const rows = document.getElementById("noticeRows");
  let notices = [];
  const dates = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  const dateText = iso => dates.format(new Date(iso + "T00:00:00Z"));
  const fold = text => text.normalize("NFKC").toLowerCase().replace(/[๐-๙]/g, digit => "๐๑๒๓๔๕๖๗๘๙".indexOf(digit));

  function element(tag, text) {
    const node = document.createElement(tag);
    node.textContent = text;
    return node;
  }

  function render() {
    const terms = fold(field.value.trim()).split(/\s+/);
    const shown = notices.filter(record => {
      const text = fold([record.name, record.titleTh, record.registration, ...record.aliases, ...record.lots, record.date, dateText(record.date)].join(" "));
      return terms.every(term => text.includes(term));
    });
    const publications = new Map();
    for (const record of shown) {
      if (!publications.has(record.url)) publications.set(record.url, []);
      publications.get(record.url).push(record);
    }
    count.textContent = publications.size ? publications.size + (publications.size === 1 ? " publication" : " publications") :
      "No matching record in this index. You can search the current FDA catalogue above.";
    rows.replaceChildren(...Array.from(publications.values(), entries => {
      const [record] = entries;
      const article = document.createElement("article");
      const date = element("time", dateText(record.date));
      date.dateTime = record.date;
      const heading = element("h2", record.titleTh);
      heading.lang = "th";
      const link = element("a", "Read FDA notice ↗");
      link.href = record.url;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.setAttribute("aria-label", "Read Thai FDA notice for " + record.name + ", " + dateText(record.date));
      const body = document.createElement("div");
      body.append(heading);
      for (const entry of entries) {
        const lots = entry.lots.length ? "Lot " + entry.lots.join(", ") : "See notice for identifying details";
        body.append(element("p", entry.name + " · " + lots + (entry.registration ? " · Reg. " + entry.registration : "")));
      }
      article.append(date, body, link);
      return article;
    }));
  }

  async function load() {
    try {
      const response = await fetch("./data/counterfeit-notices.json");
      if (!response.ok) throw new Error();
      const data = await response.json();
      notices = data.notices.sort((a, b) => b.date.localeCompare(a.date) || a.name.localeCompare(b.name));
      document.getElementById("coverage").textContent = "Human medicines in the Thai FDA Safety Alert catalogue. Index checked " + dateText(data.checkedOn) + ". A missing entry cannot establish that a pack is genuine.";
      field.addEventListener("input", render);
      render();
    } catch {
      count.textContent = "The local index could not be loaded. Open the FDA catalogue above.";
      field.disabled = true;
    }
  }
  void load();
})();
