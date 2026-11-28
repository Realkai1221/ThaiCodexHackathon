# เช็กก่อนซื้อ · Check before buying

**Proposed direction for the TSIN × OpenAI Thailand hackathon · Health and Wellness · 28 November 2026**

**Build status.** The [desktop Chrome extension](extension/) now captures an explicitly selected tab. Its [local analyzer](analyzer/) transcribes Thai speech, reads the visible label, and compares these observations with the two reviewed records below. Follow the [team setup guide](README.md#live-chrome-extension) to try the live path. The standalone phone-sized player uses prepared cues for repeatable presentations. Mobile integration is a future direction.

An older shopper hears a livestream seller say a cream can treat joint disease. The order button is on screen. With **เช็กก่อนซื้อ · Check before buying** enabled, a warning appears over the video while the seller is still talking. The shopper can tap it to hear why. The first alert should reach someone who would never think to ask for a check.

## Pitch, user and pain

> Turn it on when you start watching. Our assistant listens to the seller’s Thai and reads the product label as it appears. If an official alert covers the claim, a warning comes up on the stream. When an official record confirms a detail, a check mark tells you exactly which detail matched.

Our first user is an older Thai speaker watching a health-product sale on a phone. The seller may say the crucial words aloud while showing the label for only a moment. Checking independently means remembering the name, leaving the stream, finding the record, and interpreting it. The question we want to answer is **“Does the official information support what I just heard?”** A video alone cannot establish a product’s ingredients, the authenticity of the item being shipped, or the seller’s intent.

## Why now

- **The incident that prompted the idea.** On 30 October 2026, the Thai FDA warned about capsules sold to older consumers through livestreams and private LINE groups. The packaging displayed a supplement registration number, omitted the ingredients and manufacturing location, and the seller made cure-all claims. Use this case to introduce the shopper’s problem. [Thai FDA warning, 30 October](https://cemc.fda.moph.go.th/press-release/324)
- **A separate case we can demonstrate.** On 24 November 2026, Thailand’s Anti-Fake News Center published Thai FDA findings about Planty Life cream. Advertisements claimed it could treat bone and joint disease. The FDA found that it had been recorded as a skin-care body cream and that its cosmetic notification was cancelled on 6 July 2026. Use a **labelled recreation** of this claim for the demo. The source documents an advertisement. The team supplies the livestream format. [Official Planty Life alert, 24 November](https://www.antifakenewscenter.com/ผลิตภัณฑ์สุขภาพ/planty-life/)
- **What we add.** Mor Prom already offers FDA-number lookup. Our assistant starts checking when it hears a claim or sees a product label. The viewer can keep watching and see the finding as soon as it is available. [Thai FDA announcement about Mor Prom](https://www.fda.moph.go.th/news/160469)

## Where the viewer uses it

- **Website livestreams.** In desktop Chrome, the viewer starts the extension from the streaming tab’s toolbar. Findings appear over the stream, with a Stop button on the sign and in the toolbar.
- **Phone or streaming app.** The proposed mobile integration uses the same checker inside a supported player. A companion app could also let the viewer explicitly share a supported stream with it. Access to audio, video and an on-screen overlay needs to be tested on the first target platform before promising support for that app.
- **Hackathon demo.** Use the desktop Chrome extension on a tab playing the labelled Thai sales recreation. The [standalone player](dist/index.html) remains available as an offline fallback and rehearsal asset.

## Hack-day MVP

The desktop Chrome extension supersedes the original custom-player MVP. The current implementation checks overlapping windows automatically after the viewer starts monitoring.

The shopper enables monitoring once. Playback continues during each check. Tapping a sign opens the explanation or replays it in Thai.

| Piece | Current implementation |
| --- | --- |
| Stream capture | A Chrome extension written in JavaScript records overlapping 6.5-second audio windows and visible frames from the selected tab. The viewer can stop capture while playback continues. |
| Claim and product extraction | A local Python service uses Thai-tuned Whisper for speech and Apple Vision or Tesseract for label text. The extension excludes its own sign from the images sent for reading. |
| Evidence lookup | The [matching rules and dated sources](analyzer/evidence.py) cover one official advertising warning and one drug registration. The matcher uses both the spoken words and the on-screen product identity to decide which sign to show. |
| Overlay | Keep one stable sign in the same place, clear of captions and the product label. Use a large symbol, high contrast and short Thai text. Keep details and **ฟังคำอธิบาย** (Listen) within one tap. Clear the sign on a product change, seek or stop. Discard late results from earlier segments and avoid repeating the same alert. |

### What the signs mean

| Sign | When the shopper sees it |
| --- | --- |
| **⚠ Red triangle · มีคำเตือนจาก อย.** (FDA warning) | An official alert matches the identified product and the seller’s claim. For the Planty Life joint-disease claim, explain in Thai that the FDA recorded it as a skin-care cream and warned about the treatment claim. Offer the dated alert. |
| **✓ Green check · ข้อมูลบนฉลากตรงกับทะเบียน** (Label details match the record) | Show the matched fields beside the check. For example, with the SARA name and registration number 1A 821/43 visible, the checker can confirm that the record dated 30 June 2025 lists paracetamol 500 mg. This confirms a label detail only. A treatment promise needs evidence of its own. [Thai FDA SARA record](https://ndi.fda.moph.go.th/drug_detail/index/?rcno=4300821&rctype=1A&register=MUEgODIxLzQz) |
| **? Amber question mark · ยังยืนยันไม่ได้** (Unable to verify) | The label is unreadable, the product is ambiguous, or the reviewed sources do not cover the claim. Explain which detail is missing. Keep this state visually distinct from a green confirmation. |

### What a teammate should test

| Demo input | Expected behaviour |
| --- | --- |
| Play the Planty Life treatment claim and keep both hands off the screen. | The red warning appears automatically while the video continues. Tapping it reveals the seller’s words, the dated finding and the original link. |
| Switch to a clearly identified SARA packet and read the matching ingredient and strength. | The old sign clears. A green check names the exact detail and dated record. A delayed response from the cream segment cannot replace it. |
| Cover the name, or show a different cream with the same treatment claim. | The amber sign explains what could not be verified. The earlier warning and confirmation both stay cleared. |
| Start a fresh clip with only the seller stating a price. | Monitoring stays available quietly. A price statement alone does not trigger a medical verdict. |

## Three-minute demo

| Time | On stage |
| --- | --- |
| 0:00–0:20 | Open the labelled recreation in a Chrome tab with **Order** visible. Ask, “If the shopper never thinks to check what the seller says, who warns them before they pay?” |
| 0:20–0:40 | Show the October FDA headline. Explain that a registration number was visible while the cure claim came from the seller. Introduce Planty Life as the separate case the prototype will check. |
| 0:40–1:25 | Enable monitoring and play the labelled recreation with English subtitles. The seller says “ครีมตัวนี้รักษาโรคข้อได้” (“This cream can treat joint disease”). Let the red sign appear automatically, then tap **Listen** and open the November alert. |
| 1:25–1:50 | Let the clip switch to the SARA packet. Show the red sign clearing and the green check naming the ingredient and strength that match the dated record. |
| 1:50–2:20 | Play the obscured-label version. Show the amber question mark and the request for a clearer label. |
| 2:20–3:00 | Show one real example of how the team used Codex during development. Close with the user test: “Did the shopper notice the sign, and could they explain what it meant before ordering?” |

## User testing and submission

For the first user test, measure the time from the end of the spoken claim to the first visible sign. Observe whether an older viewer notices it without prompting and can describe what the warning or confirmation covers. Include measured results in the pitch when available. The event submission is a deck and repository, with three minutes to pitch and two minutes for questions if shortlisted. Impact, originality, Codex use, implementation and communication each carry 20% of the score. [Hackathon page](https://tsin-global.com/codex-hackathon) · [Detailed event brief and judging criteria](https://tsin-openai-hackathon.vercel.app/)

## Original four-hour Chrome extension plan

This section records the agreed four-hour implementation plan for the extension. It proposed a rolling buffer of up to 30 seconds, a tap to check, and a local Node.js API. The shipped extension uses automatic checks and the Python analyzer described above. Use the README and the current implementation section for setup and runtime behavior.

Start all three workstreams in parallel. Integrate by 90 minutes and have a complete end-to-end path by 2.5 hours. The two hours after the build are reserved for slides, backup capture and rehearsal.

### Person 1 — Chrome extension and capture

Own `extension/manifest.json`, `extension/background.js`, `extension/offscreen.html`, `extension/offscreen.js`, and capture modules. First prove user-initiated tab audio capture and playback passthrough; then implement the rolling 30-second buffer, timestamps, recent frames, and request to the local API. Coordinate integration.

**Deliverable:** Loadable unpacked extension that captures an independent browser tab and submits the selected recent segment.

### Person 2 — AI, API and evidence

Own `backend/server.js`, `backend/analyse.js`, and `backend/evidence.json`. Implement a local Node.js API, transcription and extraction, reviewed-record matching, and source-grounded structured responses. Work from prerecorded audio and screenshots while capture is in progress.

**Deliverable:** A working `POST /analyse` endpoint with fixture mode and safe `warning`, `check`, `unverified`, `unclear`, `no_claim`, and `error` responses.

### Person 3 — UI, accessibility and demo

Own `extension/content.js`, `extension/styles.css`, `extension/speech.js`, and `demo/`. Build the floating control, readable Thai panel, loading/error states, source link, reset behavior, and Thai read-aloud. Use mocked API results immediately and prepare the labelled recreation and backup recording.

**Deliverable:** Usable in-page experience with mock data, connected to the real endpoint by integration.

### Shared request and response interface

Agree this contract during the first 15 minutes so each person can work independently.

**Request:** `POST http://localhost:3000/analyse`, multipart form data with `audio` (up to 30 seconds WebM/Opus), zero or more recent `frames` (JPEG/PNG, timestamp optional), and optional `triggeredAt`/`captureStartedAt` timestamps.

**Response:**

```json
{
  "product": "Planty Life",
  "claim": "Treats joint disease",
  "transcript": "ครีมตัวนี้รักษาโรคข้อได้",
  "status": "warning",
  "explanation_th": "อย. ระบุว่า Planty Life เป็นครีมบำรุงผิว และเตือนว่าคำโฆษณาที่ว่าใช้รักษาโรคนั้นเกินจริง",
  "explanation_en": "The cited alert describes Planty Life as a body cream and reports that the disease-treatment advertising claim was excessive.",
  "source_title": "Planty Life alert",
  "source_url": "https://www.antifakenewscenter.com/ผลิตภัณฑ์สุขภาพ/planty-life/",
  "source_date": "2026-11-24",
  "matched_fields": [],
  "needs_clearer_product": false
}
```

Only include source fields when a reviewed record supports the result. `warning` requires a product and relevant claim match. `check` must name the exact label fields matched. Never map a warning to a different or unidentified product. Keep secrets in ignored `backend/.env`; commit only an `.env.example` with variable names.

### Schedule and hard milestones

| Elapsed | Person 1 | Person 2 | Person 3 | Checkpoint |
|---|---|---|---|---|
| 0:00–0:15 | Extension skeleton | API skeleton and evidence shape | UI states and Thai copy | Confirm repository ownership, API contract, and demo case |
| 0:15–1:00 | Prove tab audio and passthrough | Fixture endpoint and evidence schema | Floating control and mocked results | **Hour 1:** capture path proven, or take fallback |
| 1:00–1:30 | Rolling buffer and trigger | Transcription/extraction/matching | Read-aloud, source UI, demo clip | **Hour 1.5:** all components work independently |
| 1:30–2:30 | Connect capture to API | Connect real analysis | Wire result panel to API response | **Hour 2.5:** first end-to-end result |
| 2:30–3:00 | Stabilize capture/reset | Verify safe matching | Accessibility and Thai wording | Run the four evidence scenarios above using the tap to check flow |
| 3:00–3:30 | Integration fixes | Integration fixes | Integration fixes | **Hour 3:** feature freeze; record backup run |
| 3:30–4:00 | Verify unpacked install | Verify sources and secret handling | Rehearse click path | **Hour 4:** stop building and start demo prep |
| 4:00–6:00 | All three together | All three together | All three together | Slides, backup video, device/audio check, rehearsal and Q&A |

### Fallbacks and scope cuts

| Blocker | Fallback |
|---|---|
| Rolling buffer is unreliable | Capture 10–15 seconds after the check button is pressed. |
| Audio capture fails | Analyse recent screenshots and captions, or use a prerecorded audio fixture; identify the fallback in the demo. |
| Playback passthrough fails | Use the repository's current web player or prerecorded browser-tab demo and preserve audible playback. |
| Label/frame recognition is unreliable | Return `unclear`, ask for a clearer label, and never reuse the previous product's result. |
| API/credits/latency blocks live inference | Use deterministic fixture mode for the rehearsed Planty Life case; clearly identify mock data and retain the same interface. |
| Live evidence retrieval takes too long | Use reviewed local JSON records with source dates and URLs. |
| Thai browser voice unavailable | Keep the Thai explanation visible and use a prerecorded voiceover or available server-side speech output. |
| Compatibility with a livestream site fails | Demonstrate against the team's labelled recreation in an ordinary browser tab. |

Do not add mobile support, continuous unattended monitoring, user accounts, comprehensive live research, a full product database, or Chrome Web Store publishing in this four-hour build.

### Final two hours — demo preparation

Use the 30 October FDA warning to introduce the problem and the separate 24 November Planty Life alert as the evidence checked. Demonstrate the SARA record as a distinct example of a label-field confirmation. Keep the recreated livestream clearly labelled; the official Planty Life source describes an advertisement, not a livestream. Rehearse the live click path, source link and Thai audio on the actual presentation device. Prepare an offline backup recording and do not rely solely on venue Wi-Fi.

[Official Chrome tab capture recorder example](https://github.com/GoogleChrome/chrome-extensions-samples/tree/main/functional-samples/sample.tabcapture-recorder)
