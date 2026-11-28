# Three hours to a Health and Wellness demo

An older Thai shopper hears a seller promise a cure. Before buying, they or a family member can replay the claim and see what Thai authorities found about that product.

Demo the local upload page. Start with the KÊNH REVIEW Planty Life promotion and the Pain Relief SARA commercial. Both have real Thai audio, captured excerpts and saved upload reports. The two additional counterfeit case walkthroughs use signed Thai FDA notices. [Sources and results](web/upload/media/cases.md) The public homepage plays the real excerpts with saved reports. The [staged walkthrough](https://realkai1221.github.io/ThaiCodexHackathon/studio.html) uses prepared cues. [Local upload](http://127.0.0.1:8765/upload/) · [Public real-ad demo](https://realkai1221.github.io/ThaiCodexHackathon/)

For an offline presentation fallback, use the saved cards from fresh runs of the original Thai ads. On the rehearsal Mac, Planty took 5.5 seconds and SARA took 2.5 seconds in one warm Chrome run. The cards show the exact evidence returned to the website. [Planty Life result](tests/pre-demo/planty-ad-result.png) · [SARA result](tests/pre-demo/sara-ad-result.png)

In the original three-sample rehearsal, 24 JavaScript and 26 Python tests passed. In one warm Chrome run the seven-second clips returned a Planty warning in 5.0 seconds, a SARA label match in 7.4 seconds and an unverified result in 1.7 seconds. These are single observations. Use these actual result cards for the deck or offline fallback. [Planty](tests/pre-demo/card-planty.png) · [SARA](tests/pre-demo/card-sara.png) · [Hidden label](tests/pre-demo/card-covered.png)

A separate live SHOP CH Thailand trial read a soap offer and stayed quiet. The next evidence gap is whether older viewers understand the signs unaided. Keep the experimental text-checking branches and additional products for after rehearsal. [Live trial and usability notes](tests/person2-verification.md)

The project is visible from the owner’s public GitHub profile. The repository’s About box has no description or homepage. Person 1 can add “Thai sales-clip checker for older shoppers and caregivers” and label the Pages link as a prepared walkthrough. Use the local analyzer for the live stage demo. [Public repository](https://github.com/Realkai1221/ThaiCodexHackathon)

## Divide the next 180 minutes

Rehearse before the **15:30 London** workshop. Submit the deck and repository by **17:30**. Selected teams have three minutes to pitch and two for questions. [Organiser’s schedule and submission details](https://tsin-openai-hackathon.vercel.app/)

| Time | Person 1 — website and shopper experience | Person 2 — checker, evidence and rehearsal |
|---|---|---|
| 0–45 min | Run both FDA cases and a file-picker upload on the presentation laptop. Confirm each submits the MP4. | Warm up the model. Check both official records. Save a screenshot of each with its URL and date for offline use. |
| 45–90 min | At phone width and 200% zoom, reach replay and source by keyboard. Replace the file mid-check. Fix the largest obstacle. | Time three runs. Log finding, source, latency and replay start. Test silence, an obscured label, truncation and upload/extension agreement. |
| 90–125 min | Ask an available older Thai speaker to check a clip and explain the green sign. With permission, record completion and their exact words. | Prepare one Codex debugging example and a proposed pilot with a Thai community pharmacy. Measure how many viewers can explain what matched, and time how long it takes to open the source. |
| 125–145 min | Drive two timed rehearsals before the 15:30 workshop. Include the offline fallback on the second run. Freeze the demo. | Time the transitions and record a successful run. Save the recording and result cards on the presentation laptop. |
| 145–180 min | Take the working demo to the workshop. Fix any delivery issue that prevents a shopper from completing the example. | Revise the deck using workshop feedback and check the seven submission items below. List any remaining user testing explicitly. |

**Pass the rehearsal** when the Planty ad shows the named-claim warning and the SARA ad shows the 500 mg printed-detail comparison. The separate counterfeit case exercises should each show the listed lot. Replay a passage, switch languages and open an original notice within the three minutes.

## What to show for each 20%

| Criterion | Evidence to bring |
|---|---|
| Real-world impact | Open with the Thai FDA’s 30 October 2026 consumer complaint about livestream sales targeting older people. Show a viewer’s actual words if available. A proposed pilot can measure whether shoppers interpret the sign correctly and how long it takes to find the source. [Thai FDA notice](https://cemc.fda.moph.go.th/press-release/324) |
| Innovation and creativity | Play the same kind of spoken claim with its label visible and obscured. Explain why matching Thai speech, product identity and an official record changes the outcome. |
| Use of Codex / AI | Show how Codex reproduced the Thai explanation cutting off mid-sentence, fixed the deadline and tested it. A second example is catching small uploads rejected despite passing mocked tests. [Keyboard review](tests/overlay-keyboard-zoom-check.md) · [Read-aloud fix](https://github.com/Realkai1221/ThaiCodexHackathon/commit/8c018c5) · [Upload regressions](https://github.com/Realkai1221/ThaiCodexHackathon/commit/f27cd0f) |
| Technical implementation | Show the recognized Thai quote, label text, timestamp and source. Both entry points use the shared checker. The upload samples labels every half second, so a very brief cut can be missed. [Shared checker](analyzer/checker.py) · [Live field notes](tests/person2-verification.md) |
| Pitch and communication | Give one action per result. Inspect the warning before ordering, read the matching label detail, or seek clearer evidence. |

## Three-minute run

| Clock | Screen and voice |
|---|---|
| 0:00–0:25 | Introduce the older shopper deciding whether to buy. Play 0:07 of the original Thai Planty Life promotion to hear the joint-treatment claim. [Original](https://www.youtube.com/watch?v=k1E4TUoaJWg&t=7s) |
| 0:25–1:20 | Open the local Planty excerpt. Replay the checked words and show the FDA warning for that named claim. Explain the separate uncertainty over the product on screen. [Live check](http://127.0.0.1:8765/upload/?case=planty-ad) |
| 1:20–2:00 | Run the real SARA ad. Replay the two sampled frames, read the 500 mg detail and open the registry. Switch languages on the same result. [Live check](http://127.0.0.1:8765/upload/?case=sara-ad) |
| 2:00–2:35 | Show the extension result on the same example and one Codex-assisted fix. If the analyzer stalls, use the saved result cards or rehearsal recording and identify them as a previous run. |
| 2:35–3:00 | Close with the proposed pilot, its comprehension measure and who will review future Thai sources. Report only measurements actually collected. |

## Prepare for two minutes of questions

Rehearse these questions based on the listed roles. The first two judges cover Health and Wellness. [Official panel and tracks](https://tsin-openai-hackathon.vercel.app/#people)

| Judge | Question to rehearse |
|---|---|
| Piyalitt Ittichaiwong — Head of Medical AI at CARIVA and OpenAI Codex Ambassador | What prevents a claim from being attached to the wrong product, and can you show the regression? |
| Ukrit Angkawinitwong — healthcare investment and commercialisation | Who would pilot this in Thailand, who maintains the records and what result merits expansion? |
| Christina Yan Zhang — The Metaverse Institute and ITU working group | How could families access this across devices, and what data leaves their laptop? |
| Wattana Songpetchmongkol — urban designer and researcher | Can a first-time Thai viewer explain the green sign and find the source unaided? |
| Wijitleka Marome — Bank of Thailand, London Chief Representative | How would you measure a change in purchase decisions or exposure to loss? |

**The deck and repository together must cover** the problem, target users, proposed solution, working prototype, use of AI, potential impact and scalability. Judges shortlist from the decks, so include a real result card in the deck. The organiser asks teams building on an existing startup idea to disclose that in their submission. After rehearsal, have a qualified reviewer check any additional Thai records and their dates before expanding coverage. Identify pilot partners and savings estimates as proposals until measured. [Submission guide](https://tsin-openai-hackathon.vercel.app/#judging)
