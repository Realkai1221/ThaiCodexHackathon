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

  function buyingAdvice(finding) {
    if (finding?.state === "warning") {
      if (finding.alertLot) return {
        th: "อย่าซื้อยารุ่น " + finding.alertLot, en: "Do not buy lot " + finding.alertLot,
        detailTh: "ดูเลขรุ่นบนกล่องแล้วเทียบกับประกาศ อย. ด้านล่าง",
        detailEn: "Compare the lot on the pack with the official alert below."
      };
      // Older spoken-claim results have the reviewed source but no scope field.
      const plantyAlert = "https://www.antifakenewscenter.com/ผลิตภัณฑ์สุขภาพ/planty-life/";
      if (["spoken-claim", "printed-claim"].includes(finding.scope) || finding.source?.url === plantyAlert) return {
        th: "อย่าซื้อเพื่อหวังผลตามคำโฆษณานี้", en: "Do not buy for this advertised benefit",
        detailTh: "คำเตือนนี้เกี่ยวกับสรรพคุณที่ผู้ขายอ้าง",
        detailEn: "The warning concerns the advertised benefit."
      };
      return {
        th: "อย่าเพิ่งซื้อ อ่านคำเตือนก่อน", en: "Wait before buying. Read the warning.",
        detailTh: "ตรวจว่าประกาศเตือนตรงกับสินค้าและฉลากที่ผู้ขายแสดงหรือไม่",
        detailEn: "Check which product and label the official warning covers."
      };
    }
    if (finding?.state === "match") return {
      th: "เช็กสรรพคุณก่อนซื้อ", en: "Check the claimed benefit before buying",
      detailTh: "ทะเบียนยืนยันได้เฉพาะข้อมูลที่ระบุไว้ คลิปนี้ยังบอกไม่ได้ว่าของในกล่องเป็นของแท้หรือได้ผลตามคำโฆษณา",
      detailEn: "The record covers label details. The contents of this pack and the promised benefit are still unverified."
    };
    if (!finding || finding.state === "quiet") return {
      th: "ถ้าจะซื้อ รอให้แน่ใจก่อน", en: "Buying? Wait for evidence.",
      detailTh: "ยังไม่มีผลยืนยันคำโฆษณาในช่วงนี้ หากสนใจซื้อ ให้นำภาพฉลากและคำโฆษณาไปถามเภสัชกรก่อน",
      detailEn: "No health claim has been verified in this segment. If you are thinking of buying, show a pharmacist the label and the seller’s claim first."
    };
    return {
      th: "รอก่อนซื้อ ถามเภสัชกร", en: "Wait before buying. Ask a pharmacist.",
      detailTh: "ขอภาพฉลากที่ชัดเจน แล้วนำไปถามเภสัชกรพร้อมคำโฆษณาที่ได้ยิน",
      detailEn: "Ask for a clear label and show it to a pharmacist along with the seller’s claim."
    };
  }

  globalThis.checkBeforeBuyingCopy = { sourceUrl, sourceLabel, speechText, buyingAdvice };
})();
