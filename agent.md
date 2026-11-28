# เช็กก่อนซื้อ · Check before buying

**Proposed direction for the TSIN × OpenAI Thailand hackathon · Health and Wellness · 28 November 2026**

An older shopper hears a livestream seller say a cream can treat joint disease. The order button is on screen. In those few seconds, what could help them decide? Give the viewer one button, **เช็กก่อนซื้อ · Check before buying**, that brings the seller’s words and a relevant official warning into the same view.

## Pitch, user and pain

> Our Thai-language assistant lets a shopper check a health claim while the seller is still on screen. One tap captures what the seller just said, looks up the product in published Thai health alerts, and reads the finding aloud before the shopper pays.

Our first user is an older Thai speaker watching a health-product sale on a phone. The seller may say the crucial words aloud while showing the label for only a moment. Checking independently means remembering the name, leaving the stream, finding the record, and interpreting it. The question we want to answer is **“Does the official information support what I just heard?”** A video alone cannot establish a product’s ingredients, the authenticity of the item being shipped, or the seller’s intent.

## Why now

- **The incident that prompted the idea.** On 30 October 2026, the Thai FDA warned about capsules sold to older consumers through livestreams and private LINE groups. The packaging displayed a supplement registration number, omitted the ingredients and manufacturing location, and the seller made cure-all claims. Use this case to introduce the shopper’s problem. [Thai FDA warning, 30 October](https://cemc.fda.moph.go.th/press-release/324)
- **A separate case we can demonstrate.** On 24 November 2026, Thailand’s Anti-Fake News Center published Thai FDA findings about Planty Life cream. Advertisements claimed it could treat bone and joint disease. The FDA found that it had been recorded as a skin-care body cream and that its cosmetic notification was cancelled on 6 July 2026. Use a **labelled recreation** of this claim for the demo. The source documents an advertisement. The team supplies the livestream format. [Official Planty Life alert, 24 November](https://www.antifakenewscenter.com/ผลิตภัณฑ์สุขภาพ/planty-life/)
- **What we add.** Mor Prom already offers FDA-number lookup. Our starting point is a spoken promise. We extract it, connect it to the product on screen, and explain the relevant finding in Thai. [Thai FDA announcement about Mor Prom](https://www.fda.moph.go.th/news/160469)

## Hack-day MVP

Build one phone-sized web player for a prerecorded Thai sales clip. The viewer taps during playback and the app runs the check on the preceding segment. A plugin for a real streaming platform is a possible follow-up. The team can validate the interaction in its own player first.

| Piece | Suggested implementation |
| --- | --- |
| Player | React and TypeScript. Load a team-recorded clip, keep the check button visible, and use the playback time to select the recent audio and current frame. |
| Claim and product extraction | Use Thai speech-to-text for the seller’s words and a vision model for the name on the label. Keep the transcript, timestamp and visible name available for inspection. Send model requests through a small server-side endpoint. |
| Evidence lookup | Start with a local JSON file of reviewed alerts. Store the product name, aliases, claim covered, dated finding, issuing body and source URL. Match the product and the meaning of the claim before displaying a claim-specific warning. |
| Result | Show the claim, a one-sentence finding in large Thai text, and the source and date. Add **ฟังคำอธิบาย** (Listen) and **อ่านประกาศต้นฉบับ** (Read the original alert). Use a Thai voice for read-aloud. |

### What a teammate should test

| Demo input | Expected behaviour |
| --- | --- |
| The Planty Life label is readable and the seller says the cream treats joint disease. | Show the dated warning and the original link. The explanation could read “อย. ระบุว่า Planty Life เป็นครีมบำรุงผิว และเตือนว่าคำโฆษณาที่ว่าใช้รักษาโรคข้อนั้นเกินจริง” |
| The same claim is spoken, but the product name is covered and never spoken. | Keep the transcript and ask for a clearer label. Clear any product or warning left over from the previous check. |
| A different, clearly named cream makes the same claim. | Say “We couldn’t verify this claim from the alerts we checked.” The Planty Life alert belongs to a different product. |
| The Planty Life label is visible and the seller only states the price. | Show that no treatment claim was heard in this segment. A price statement alone does not support a claim-specific warning. |

## Three-minute demo

| Time | On stage |
| --- | --- |
| 0:00–0:20 | Open on the labelled recreation with English subtitles. The seller says “ครีมตัวนี้รักษาโรคข้อได้” (“This cream can treat joint disease”). Pause with **Order** visible. Ask, “What could you check before tapping that button?” |
| 0:20–0:40 | Show the October FDA headline. Explain that a registration number was visible while the cure claim came from the seller. Introduce Planty Life as the separate case the prototype will check. |
| 0:40–1:25 | Tap **เช็กก่อนซื้อ**. Show the timestamped words, the name read from the label, and the finding. Tap **Listen** so the judges hear the shopper’s experience. |
| 1:25–1:50 | Open the November alert. Point to the product name, its recorded purpose, and the finding about the advertisement. |
| 1:50–2:20 | Replay the obscured-label version. Show the assistant asking for the label. The audience can see why the same words produce a different result. |
| 2:20–3:00 | Show one real example of how the team used Codex during development. Close by asking, “Can an older Thai viewer explain the warning in their own words and find its source before ordering?” Explain how the team will test this. |

## How to split the build

1. **Evidence and Thai copy.** Read the original alerts, prepare the first evidence record, and check the Thai script, subtitles, and read-aloud wording.
2. **Player and extraction.** Record the two clip versions. Wire the tap to the selected audio and frame, then return the heard claim and visible product name.
3. **Matching and demo.** Connect the extracted fields to the evidence record, implement the result screen, and run the four cases above. Rehearse the source click and Thai audio on the presentation device.

For the first user test, record time from tap to explanation and whether the viewer can say what the warning covers. Include measured results in the pitch when available. The event submission is a deck and repository, with three minutes to pitch and two minutes for questions if shortlisted. Impact, originality, Codex use, implementation and communication each carry 20% of the score. [Hackathon page](https://tsin-global.com/codex-hackathon) · [Detailed event brief and judging criteria](https://tsin-openai-hackathon.vercel.app/)
