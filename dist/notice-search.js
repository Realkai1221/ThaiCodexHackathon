/* Search the public Thai FDA Safety Alert catalogue from the static checker. */
(() => {
  "use strict";

  const origin = "https://safetyalert.fda.moph.go.th";
  // These FDA notices are indexed under ยา (medicines) and concern veterinary products.
  const veterinaryPaths = new Set(["/notification/nexgard", "/notification/bravecto"]);
  const changed = () => new Error("The FDA search results could not be read.");

  function searchUrl(query) {
    const url = new URL("/", origin);
    url.searchParams.set("s", query.trim());
    return url.href;
  }

  function readResults(html) {
    // A detached template keeps the official site's scripts, images and frames inert.
    const template = document.createElement("template");
    template.innerHTML = html;
    const content = template.content.querySelector(".search-content");
    const count = content?.querySelector("h3 span")?.textContent.match(/ผลลัพธ์การค้นหา\s+([\d,]+)\s+รายการ/);
    const table = content?.querySelector("table");
    const headers = table?.tHead?.rows[0]?.cells;
    const rows = table?.tBodies[0]?.rows;
    if (!count || !rows || headers?.[1]?.textContent.trim() !== "ชื่อเรื่อง" ||
        headers?.[3]?.textContent.trim() !== "หมวดหมู่" || headers?.[4]?.textContent.trim() !== "วันที่เผยแพร่") {
      throw changed();
    }
    const total = Number(count[1].replaceAll(",", ""));
    if ((total > 0 && !rows.length) || rows.length > total) throw changed();

    const notices = [];
    for (const row of rows) {
      const cells = row.cells;
      if (cells.length < 6) throw changed();
      const title = cells[1].textContent.trim();
      if (cells[3].textContent.trim() !== "ยา" || !/ยาปลอม|counterfeit|falsified/i.test(title) ||
          /ยาสัตว์|ยาสำหรับสัตว์|ใช้ในสัตว์|สำหรับสัตว์|\bveterinary\b/i.test(title)) continue;
      const href = cells[5].querySelector("a[href]")?.getAttribute("href");
      if (!href) throw changed();
      const url = new URL(href, origin);
      const path = url.pathname.replace(/\/$/, "");
      if (url.origin === origin && !url.username && !url.password && path.startsWith("/notification/") &&
          !veterinaryPaths.has(path)) {
        notices.push({ title, date: cells[4].textContent.trim(), url: url.href });
      }
    }
    // The FDA displays up to 50 rows on this page. Its results link includes pagination.
    return { total, examined: rows.length, notices };
  }

  async function search(query, { signal } = {}) {
    if (!query.trim()) throw new Error("Enter a search term.");
    const url = searchUrl(query);
    const response = await fetch(url, { signal, credentials: "omit", referrerPolicy: "no-referrer", redirect: "error" });
    if (!response.ok) throw new Error("The FDA search returned HTTP " + response.status + ".");
    return { ...readResults(await response.text()), url };
  }

  window.NoticeSearch = { search, searchUrl };
})();
