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
- **Hackathon demo.** Build one phone-sized web player for a prerecorded Thai sales clip. Process the clip as it plays and use the same signs planned for the plugin. Label the footage as a recreation. Each result should come from the words and frames seen so far.

## Hack-day MVP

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
| 0:00–0:20 | Open on the phone-sized player with **Order** visible. Ask, “If the shopper never thinks to check what the seller says, who warns them before they pay?” |
| 0:20–0:40 | Show the October FDA headline. Explain that a registration number was visible while the cure claim came from the seller. Introduce Planty Life as the separate case the prototype will check. |
| 0:40–1:25 | Enable monitoring and play the labelled recreation with English subtitles. The seller says “ครีมตัวนี้รักษาโรคข้อได้” (“This cream can treat joint disease”). Let the red sign appear automatically, then tap **Listen** and open the November alert. |
| 1:25–1:50 | Let the clip switch to the SARA packet. Show the red sign clearing and the green check naming the ingredient and strength that match the dated record. |
| 1:50–2:20 | Play the obscured-label version. Show the amber question mark and the request for a clearer label. |
| 2:20–3:00 | Show one real example of how the team used Codex during development. Close with the user test: “Did the shopper notice the sign, and could they explain what it meant before ordering?” |

## How to split the build

1. **Evidence and Thai copy.** Prepare the Planty Life warning and SARA label record. Check the Thai script, subtitles, badge wording and read-aloud explanation.
2. **Player and extraction.** Record the product switch and the obscured-label example. Wire playback to automatic audio and frame analysis and keep results tied to the correct segment.
3. **Matching and demo.** Implement the three signs, run the four cases above, and rehearse source lookup and Thai audio on the presentation device.

For the first user test, measure the time from the end of the spoken claim to the first visible sign. Observe whether an older viewer notices it without prompting and can describe what the warning or confirmation covers. Include measured results in the pitch when available. The event submission is a deck and repository, with three minutes to pitch and two minutes for questions if shortlisted. Impact, originality, Codex use, implementation and communication each carry 20% of the score. [Hackathon page](https://tsin-global.com/codex-hackathon) · [Detailed event brief and judging criteria](https://tsin-openai-hackathon.vercel.app/)
