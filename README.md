# ชัวร์ก่อน (SureKon)

- **[Vercel](https://surekon-judges.vercel.app/)** — Main demo for judges. Choose **Check a video** to try an MP4 without signing in.
- **[GitHub Pages](https://realkai1221.github.io/ThaiCodexHackathon/)** — Alternate site with the Chrome extension demo and case archive.

[Watch the SureKon pitch on YouTube](https://youtu.be/4t8VDLEKfoU)

[Watch the Chrome extension in action](https://surekon-judges.vercel.app/#extension) · [Explore the case archive](https://surekon-judges.vercel.app/#ads)

A Thai-language shopping-stream checker for the TSIN × OpenAI hackathon. The Chrome extension reads a selected tab’s audio and video while a local service checks the spoken claim and visible label against reviewed Thai records.

**For judges — photo analysis is partially implemented.** SureKon’s AI product investigator already lets you choose a product photo or paste a screenshot. The demo backend has no OpenAI API key configured, so it cannot analyse the image or return a finding. To try a working check now, upload an MP4 clip.

The [presentation guide](presentation/README.md) includes the Planty Life YouTube warning recordings, the SARA label match, and the Vistra TikTok LIVE recording and screenshot.

Start the local analyzer and open the [live clip checker](http://127.0.0.1:8765/upload/). The [two-person rehearsal plan](PRE_DEMO.md) includes the judging criteria, a three-minute script and screenshots from actual runs. The [public demo](https://realkai1221.github.io/ThaiCodexHackathon/) plays both original Thai ad excerpts and shows saved checker results and Chrome capture evidence in Thai and English.

## Open the site locally

Download the [main branch ZIP](https://github.com/Realkai1221/ThaiCodexHackathon/archive/refs/heads/main.zip) and extract it, or clone the repository. From the repository root, run:

```sh
python3 preview.py --open
```

The preview opens at http://127.0.0.1:4388/. It includes the film, extension recordings, case archive and browser-based claim checker. For a fresh MP4 check, also start the [analyzer](analyzer/README.md), then open **Check a video**. On macOS, you can start the analyzer with `./Start-Analyzer.command`. The [photo investigator](#ai-product-investigator) uses a separate local service and API key.

## Live Chrome extension

Download and extract the [current build](https://github.com/Realkai1221/ThaiCodexHackathon/archive/refs/heads/main.zip), or update your local `main` branch. Use the analyzer and extension from the same checkout. When upgrading, restart the analyzer and click **Reload** on SureKon in `chrome://extensions`.

1. **Start the local analyzer.** Follow the [setup commands](analyzer/README.md) from the repository root and leave its terminal running. The first start downloads the speech model. Check that [analyzer health](http://127.0.0.1:8765/health) reports `ready` and `"liveSources":true`.
2. **Load the extension in desktop Chrome 116 or newer.** Open `chrome://extensions`, enable **Developer mode**, choose **Load unpacked**, and select the **extension** folder containing `manifest.json`.
3. **Enable it on a stream.** Play a Thai-language stream in a regular website tab. Open **ชัวร์ก่อน (SureKon)** from the Chrome toolbar and select **Start checking this tab**. You can close the popup. The stream stays audible and a finding appears over the video when evidence is available.
4. **Inspect or stop.** Open a sign for the explanation, the original source when available, and Thai read-aloud on systems with a locally installed Thai voice. Choose **Stop checking** to end capture. Navigating away or closing the selected tab also ends the session.

**Keyboard access.** In Chrome, **Alt+Shift+K** focuses the sign in the monitored tab. Press **Enter** to inspect it and **Escape** to close the panel. **Alt+Shift+X** stops capture. On a Mac, use **Option** for Alt. The toolbar popup lists your actual bindings under **แป้นพิมพ์ลัด · Keyboard shortcuts** and links to Chrome’s shortcut settings.

**Present the original Planty Life advertisement.** On the presentation Mac, restart the local analyzer if needed and reload the unpacked extension in `chrome://extensions`. Open the [publisher’s YouTube video](https://www.youtube.com/watch?v=k1E4TUoaJWg), pause at the beginning, select **Start checking this tab**, then play. Two fresh Chrome runs showed a warning around 0:03. Open the sign to see the Thai wording about strengthening bone tissue and cartilage and the dated official findings. The analyzer reads the name and advertising text in two separate video frames. [Thai FDA findings](https://www.antifakenewscenter.com/ผลิตภัณฑ์สุขภาพ/planty-life/)

To demonstrate the narrator's claim, pause the ad at 0:05 before starting the extension. Play with sound. On the presentation Mac the spoken warning appeared around 0:22 in a recorded run. Open it to show the Thai transcript, the explanation and the official source. [Cue the original ad at 0:05](https://www.youtube.com/watch?v=k1E4TUoaJWg&t=5s)

The sign stays available through quiet audio and the end of Thai read-aloud, until a new finding replaces it, the product changes, the viewer seeks or stops, or 20 seconds elapse from the end of the last matching capture window. When the panel closes with focus on one of its controls, focus returns to the sign. The SARA check names the matched detail on the collapsed sign: **พาราเซตามอล 500 มก. ตรงทะเบียน**.

**Checking a new health product.** When a label or health-product claim is detected, SureKon can show **ยังยืนยันไม่ได้ · Unable to verify** automatically. Open the amber sign to see what was read, any relevant words heard, which official source was checked and what it establishes. A related registration can help a shopper compare the full name and serial on the pack. An advertised benefit or the authenticity of an individual package requires separate evidence.

Speech recognition and label reading run on the viewer’s computer. The automatic checker sends only a short product identifier to the Thai FDA. It looks up a formatted food serial in the food register, or searches safety notices by product name. A search that returns zero notices leaves the claim unverified. Existing checks also cover two counterfeit lot alerts, the Planty Life joint-treatment warning and SARA’s ingredient and strength. A camera cut, inaudible speech or unreadable packaging can still leave a passage without a finding.

Chrome grants tab capture when you invoke the extension on a tab. [Chrome tab capture documentation](https://developer.chrome.com/docs/extensions/reference/api/tabCapture)

Teammates on macOS can check their analyzer installation with `python tests/check-live-analyzer.py` in the activated environment. The [six-case check](tests/check-live-analyzer.py) generates Thai speech locally and sends it with product-card images through the same endpoint Chrome uses.

## Check an uploaded clip

Start the analyzer from this checkout and open the [local upload page](http://127.0.0.1:8765/upload/). Choose an MP4 with video and audio, up to 2 GB, and press **ตรวจคลิป · Check clip**. A video longer than a minute is checked one minute at a time, starting at the playhead, so move the playhead to where the seller starts talking. Finding times refer to the full video. When no reviewed record covers the product, the checker reads the clearest product name or Thai food serial (for example 13-1-00449-5-0241) shown in the clip and checks it with the Thai FDA food register or safety-notice search. Only that identifier leaves the computer. A registered product is not proof that the claim is allowed or that the pack is genuine. The drug register cannot be reached from outside Thailand. Select a finding’s timestamp to replay the passage, or open its source to inspect the record. The page works with the Chrome extension switched off.

**For the live demo, start with the original Thai advertisements.** The Planty Life promotion at 0:07–0:17 contains a joint-treatment claim covered by an official warning. The SARA commercial at 0:05–0:13.5 shows a printed ingredient and strength that the checker can compare with the medicine registry. In the second example the model leaves the spoken claims unresolved. The website offers the publisher’s player, the check recorded on 28 November 2026 and a link to the official evidence. [Run Planty Life](http://127.0.0.1:8765/upload/?case=planty-ad) · [Run SARA](http://127.0.0.1:8765/upload/?case=sara-ad) · [Source timings and measured results](web/upload/media/cases.md)

A fresh clone or repository ZIP includes the same two short excerpts used for these checks. Start the local analyzer and choose **Check Planty Life excerpt** or **Check SARA excerpt** to run the bundled MP4 through the upload checker. You can also select the files directly with the MP4 picker. The original YouTube players load when opened. [Planty Life excerpt](web/upload/media/planty-ad.mp4) · [SARA excerpt](web/upload/media/sara-ad.mp4)

Choose [ALLERGIN SYRUP](http://127.0.0.1:8765/upload/?case=allergin) or [SIDEGRA 100 mg](http://127.0.0.1:8765/upload/?case=sidegra) to run a narrated case based on an actual Thai FDA counterfeit alert. Read the lot in the video, compare it with the detected frame text and open the official notice for photographs of the seized product. A warning identifies a product and lot listed in that alert. Physical examination or laboratory testing establishes authenticity. [ALLERGIN SYRUP L2511035](https://safetyalert.fda.moph.go.th/notification/allergin-syrup-l2511035) · [SIDEGRA 100 mg A665200](https://safetyalert.fda.moph.go.th/notification/sidegra-a665200)

The **ไทย / English** switch changes the controls, findings and read-aloud language, including after a check. The evidence boxes retain the original speech transcript and detected label text. An installed voice in the chosen language enables read-aloud. **More examples** opens the staged Planty Life warning, SARA ingredient-and-strength match and obscured-label example. Every case and sample sends its MP4 through the regular upload endpoint.

### Use the same MP4 for Chrome and clip uploads

From the repository root, activate the analyzer environment on a Mac with the Kanya voice and run the following commands. Choose a new output filename if the file already exists.

```sh
python tests/check-live-analyzer.py --make-test-clip /tmp/thai-checker-replay/claim.mp4
python -m http.server 8770 --bind 127.0.0.1 --directory /tmp/thai-checker-replay
```

Open the [local test video](http://127.0.0.1:8770/claim.mp4) in desktop Chrome. Enable the extension on that tab, then play or replay the video. The visible card reads Planty Life. The Thai voice makes the arthritis claim at 5, 14 and 23 seconds, with pauses between readings. The file contains just the label and audio. The extension supplies any sign during playback. The upload developer can select this same MP4 and compare the returned state and official source.

See the [Person 2 test results](tests/person2-verification.md) for measured warning timing, Thai read-aloud, product changes and observations from a public Thai shopping broadcast.

To test a warning followed by silence, generate a separate MP4 with `python tests/check-live-analyzer.py --make-test-clip /tmp/thai-checker-replay/one-claim.mp4 --single-claim`. Start monitoring before playback. This version speaks the claim once at one second and leaves enough silence to check the original expiry.

For a Thai-speaking viewer to try the green sign and Listen, run `python tests/check-live-analyzer.py --make-test-clip /tmp/thai-checker-replay/sara.mp4 --product sara`. Play [the SARA test video](http://127.0.0.1:8770/sara.mp4) with the same local server and Chrome extension.

## Public demo on GitHub Pages

The public homepage plays the bundled excerpts with their saved results. Fresh clip analysis runs at the [local upload page](http://127.0.0.1:8765/upload/) after [analyzer setup](analyzer/README.md). When updating the examples, run `python scripts/prepare_public_examples.py` in the analyzer environment, commit the updated `dist/` alongside the source assets, and publish the contents of `dist/` at the root of the `gh-pages` branch. The deployed homepage is [SureKon](https://realkai1221.github.io/ThaiCodexHackathon/).

## Prerecorded player

**[Play the staged walkthrough on GitHub Pages](https://realkai1221.github.io/ThaiCodexHackathon/studio.html)** · [Download the offline demo](https://github.com/Realkai1221/ThaiCodexHackathon/archive/refs/heads/main.zip)

**Presenting to judges?** The [62-second widescreen pitch video](https://raw.githubusercontent.com/Realkai1221/ThaiCodexHackathon/main/dist/media/presentation.mp4) includes the Thai sales audio, English narration, captions and all three findings. It plays as a standalone MP4. The [portrait sales clip](dist/media/demo.mp4) is the footage used by the interactive player.

## AI product investigator

The agent answers “Is this product what they say?” from a frame of the shopping video and the seller’s words.

1. **Look.** A GPT vision model copies what the frame shows: product name, registration or notification number, form and ingredients. It also lists the seller’s health claims, and code drops any quote that is not in the transcript.
2. **Reviewed records.** The product is checked against the same Thai FDA alerts, registration record and supplement rule as the public checker.
3. **Official search.** The agent searches Thai FDA, Oryor and Anti-Fake News Center sources. It opens cited pages and checks whether their text mentions the specific product and any other identifiers visible on the label. Matching pages are offered for review.
4. **Decide.** Fixed rules compare the observation with reviewed records and advertising rules. A search result or a printed registration number on its own leaves the claim unverified. A readable drug registration number can also link to its Thai FDA record.

A green sign confirms registration details, not that a particular pack is genuine. A video cannot show what is inside it.

```sh
export OPENAI_API_KEY=...          # keep it out of the repository
python3 -m analyzer.agent_api      # no installs needed
```

Open the [local agent page](http://127.0.0.1:8767/agent/), paste a screenshot or pick a sample frame, and select **Investigate**. In Chrome, reload the extension, open its popup on the shopping tab and choose **Investigate this product**. The extension sends a screenshot of the tab and the last words the live checker heard. Set `AGENT_MODEL` to change the model (default `gpt-4.1`). Run the tests with `python3 -m unittest analyzer.test_agent -v`.

## Check a claim on the public site

**[Check a claim](https://realkai1221.github.io/ThaiCodexHackathon/#checker)** works on any phone or laptop with no install. Type or say (Chrome, Edge or Safari) what the seller said and add the name or number on the label. The page returns the same signs as the extension: an official warning, a label match, a rule finding, or *unable to verify*. It shows how each result was decided and links the dated source. Matching runs in the browser against [reviewed records](dist/data/records.js): four product records from Thai FDA notices and one FDA rule that covers every food supplement. Link a case directly with `?case=planty#checker`, `sara`, `ya-phi-bok`, `black-magic`, `any-supplement`, `hidden` or `negated`. Run its checks with `node --test tests/claim-check.test.cjs`.

## Run the interactive demo

Download the repository, open `dist/studio.html` in a browser, and select **Play demo**. Monitoring starts enabled. The clip, evidence records, subtitles and Thai explanations are bundled. The original government source links open online.

To serve the demo over HTTP, run this from the repository root and open [the local player](http://localhost:8000).

```sh
python3 -m http.server 8000 --directory dist
```

## What to show

| Time in the sales clip | What the audience sees |
| --- | --- |
| 0:00–0:10 | The presenter quotes a price. The monitor waits for a claim it can check. |
| 0:11 | A red sign appears after the Planty Life joint-disease claim. Open the finding to see the FDA’s published assessment or play the Thai explanation. |
| 0:16–0:26 | The product changes and the old warning clears. A green sign confirms that the stated ingredient and strength match the SARA registration record. |
| 0:31–0:42 | The label is obscured. When the seller makes a treatment claim, an amber sign explains that the product cannot be identified. |

Use the chapter buttons to rehearse a scene. Switch monitoring off during a finding to remove the sign while the video keeps playing.

## How the prerecorded player works

The film is an AI-generated photographic reenactment with camera movement and synthetic Thai speech. Its transcript and visible label details are annotated in advance. As the video plays, this standalone player compares the annotations available at the current playback time with the reviewed records. The [team brief](agent.md) explains the product direction and pitch.

The staged player lives in `dist/studio.html`, `dist/styles.css` and `dist/player.js`. After changing cue times or evidence, run the playback checks with Node.js.

```sh
node --test tests/playback.test.cjs
```

The demo uses the [Planty Life alert](https://www.antifakenewscenter.com/ผลิตภัณฑ์สุขภาพ/planty-life/) and the [Thai FDA SARA record](https://ndi.fda.moph.go.th/drug_detail/index/?rcno=4300821&rctype=1A&register=MUEgODIxLzQz). The original idea came from the [October livestream warning](https://cemc.fda.moph.go.th/press-release/324).
