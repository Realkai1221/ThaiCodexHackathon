/* Reviewed Thai records used by the public claim checker (check.html).
   Every entry must come from an official page that a teammate has opened.
   To add a record, copy an entry, fill every field from the source page,
   and add a test case in tests/claim-check.test.cjs. */
(function (root) {
  "use strict";

  const sources = {
    plantyAlert: {
      title: "Anti-Fake News Center · Thai FDA findings on Planty Life",
      titleTh: "ศูนย์ต่อต้านข่าวปลอม · ข้อมูลจาก อย. เรื่อง Planty Life",
      date: "2026-11-24",
      url: "https://www.antifakenewscenter.com/ผลิตภัณฑ์สุขภาพ/planty-life/"
    },
    saraRecord: {
      title: "Thai FDA drug registration 1A 821/43",
      titleTh: "อย. · ทะเบียนยา 1A 821/43",
      date: "2025-06-30",
      url: "https://ndi.fda.moph.go.th/drug_detail/index/?rcno=4300821&rctype=1A&register=MUEgODIxLzQz"
    },
    blackMagicAlert: {
      title: "Thai FDA press release 82/2568 · Black Magic Plus supplement",
      titleTh: "อย. ข่าวแจก 82/2568 · ผลิตภัณฑ์เสริมอาหาร ตรา แบล็ค เมจิก พลัส",
      date: "2025-01-15",
      url: "https://cemc.fda.moph.go.th/press-release/218"
    },
    yaPhiBokAlert: {
      title: "Thai FDA press release 14/2570 · “Ya Phi Bok” capsules sold to older people",
      titleTh: "อย. ข่าวแจก 14/2570 · เตือนภัย “ยาผีบอก” หลอกผู้สูงอายุ",
      date: "2026-10-30",
      url: "https://cemc.fda.moph.go.th/press-release/324"
    },
    supplementRule: {
      title: "Thai FDA press release 23/2569 · supplement advertising rules for influencers",
      titleTh: "อย. ข่าวแจก 23/2569 · เตือนอินฟลูเอนเซอร์ อย่ารีวิวอาหารเสริมเกินจริง",
      date: "2025-10-16",
      url: "https://cemc.fda.moph.go.th/press-release/261/"
    },
    threeChecks: {
      title: "Thai FDA press release 120/2569 · crackdown on exaggerated supplement ads",
      titleTh: "อย. ข่าวแจก 120/2569 · คุมเข้มโฆษณาเกินจริง ผลิตภัณฑ์เสริมอาหาร",
      date: "2026-03-06",
      url: "https://www.fda.moph.go.th/news/060369/"
    }
  };

  /* kind: "alert" = an official warning about one product.
           "registration" = an official record of what a product contains. */
  const records = [
    {
      id: "planty-life",
      kind: "alert",
      name: "Planty Life",
      nameTh: "แพลนตี้ ไลฟ์",
      category: "cosmetic",
      aliases: ["planty\\s*-?\\s*life", "แพลนตี้\\s*ไลฟ์"],
      numbers: [],
      claims: ["treat"],
      summaryEn: "Advertised as treating bone and joint disease. The FDA found it was notified as a skin-care body cream; the notification was cancelled on 6 July 2026.",
      summaryTh: "โฆษณาว่ารักษาโรคกระดูกและข้อ อย. พบว่าจดแจ้งเป็นครีมบำรุงผิว และยกเลิกใบรับจดแจ้งเมื่อ 6 ก.ค. 2569",
      claimMatchTh: "อย. ระบุว่า Planty Life เป็นครีมบำรุงผิว และเตือนว่าคำโฆษณารักษาโรคข้อและกระดูกเกินจริง",
      claimMatchEn: "The Thai FDA identified Planty Life as a skin-care body cream and warned that its bone and joint treatment claims are exaggerated.",
      source: sources.plantyAlert
    },
    {
      id: "black-magic-plus",
      kind: "alert",
      name: "Black Magic Plus",
      nameTh: "แบล็ค เมจิก พลัส",
      category: "supplement",
      aliases: ["black\\s*magic(?:\\s*plus)?", "แบล็ค\\s*เมจิก(?:\\s*พลัส)?", "แบล็คเมจิก"],
      numbers: ["1012626150252"],
      claims: ["whitening"],
      summaryEn: "A food supplement advertised on TikTok as making skin white. The FDA found the claim false or deceptive; the manufacturer cancelled food number 10-1-26261-5-0252 on 23 Aug 2024.",
      summaryTh: "ผลิตภัณฑ์เสริมอาหารโฆษณาบน TikTok ว่าทำให้ผิวขาว อย. พบว่าเป็นการโฆษณาเท็จหรือหลอกลวง ผู้ผลิตแจ้งยกเลิกเลขสารบบอาหาร 10-1-26261-5-0252 เมื่อ 23 ส.ค. 2567",
      claimMatchTh: "อย. พบว่าโฆษณาว่าทำให้ผิวขาวของผลิตภัณฑ์นี้เป็นเท็จหรือหลอกลวง และไม่ได้รับอนุญาตโฆษณา",
      claimMatchEn: "The Thai FDA found this product's skin-whitening advertising false or deceptive and unapproved.",
      source: sources.blackMagicAlert
    },
    {
      id: "ya-phi-bok",
      kind: "alert",
      name: "“Ya Phi Bok” capsules",
      nameTh: "ยาผีบอก",
      category: "supplement",
      aliases: ["ยาผีบอก", "ya\\s*phi\\s*bok"],
      numbers: ["3910586550141"],
      claims: ["treat", "cureAll"],
      summaryEn: "Unbranded capsules sold to older people as a secret formula that cures everything. The label showed food supplement number 39-1-05865-5-0141 without ingredients or place of manufacture. The FDA warned they may contain steroids.",
      summaryTh: "แคปซูลไม่มียี่ห้อ ขายให้ผู้สูงอายุ อ้างสูตรลับรักษาได้ครอบจักรวาล ฉลากแสดงเลข อย. ผลิตภัณฑ์เสริมอาหาร 39-1-05865-5-0141 แต่ไม่แสดงสูตรและสถานที่ผลิต อย. เตือนว่าอาจมีสเตียรอยด์",
      claimMatchTh: "อย. เตือนภัยแคปซูลที่อ้างว่ารักษาได้ครอบจักรวาล ไม่มีผลิตภัณฑ์เสริมอาหารใดรักษาโรคได้ และอาจมีสเตียรอยด์อันตราย",
      claimMatchEn: "The Thai FDA warned about capsules claimed to cure everything. No food supplement can treat disease, and these may contain dangerous steroids.",
      source: sources.yaPhiBokAlert
    },
    {
      id: "sara-500",
      kind: "registration",
      name: "SARA",
      nameTh: "ซาร่า",
      category: "drug",
      aliases: ["(?<![a-z0-9])sara(?![a-z0-9])", "ซาร่า"],
      numbers: ["1A821/43"],
      ingredient: "paracetamol",
      ingredientTh: "พาราเซตามอล",
      strengthMg: 500,
      claims: [],
      summaryEn: "Registered medicine 1A 821/43. The record lists paracetamol 500 mg per tablet. A match confirms the stated ingredient and strength only.",
      summaryTh: "ยาทะเบียน 1A 821/43 ทะเบียนระบุพาราเซตามอล 500 มิลลิกรัมต่อเม็ด การตรงกันยืนยันเฉพาะตัวยาและความแรงที่กล่าวถึง",
      source: sources.saraRecord
    }
  ];

  /* A rule covers every product of a category, including products with no
     record of their own. */
  const rules = [
    {
      id: "supplement-claims",
      categories: ["supplement", "food"],
      claims: ["treat", "cureAll", "prevent", "weightFast", "sexual", "instant", "safety", "endorsement"],
      titleTh: "คำโฆษณานี้ผิดหลัก อย.",
      titleEn: "Not an allowed supplement claim",
      detailTh: "อย. ระบุว่าห้ามโฆษณาผลิตภัณฑ์เสริมอาหารว่ารักษา บำบัด หรือป้องกันโรค และห้ามใช้คำอย่าง “ปลอดภัย 100%” หรือ “แพทย์แนะนำ” ผู้ฝ่าฝืนมีโทษจำคุกไม่เกิน 3 ปี หรือปรับไม่เกิน 30,000 บาท หรือทั้งจำทั้งปรับ",
      detailEn: "The Thai FDA says food supplements may not be advertised as treating, curing or preventing disease, or as “100% safe” or “doctor recommended”. Violations of Food Act section 40 carry up to 3 years in prison, a fine of up to 30,000 baht, or both.",
      source: sources.supplementRule,
      alsoSource: sources.threeChecks
    }
  ];

  const data = { sources, records, rules };
  if (typeof module !== "undefined" && module.exports) module.exports = data;
  else root.CBB_DATA = data;
})(typeof window !== "undefined" ? window : globalThis);
