# เช็กก่อนซื้อ · Check before buying

A Thai-language shopping-stream checker for the TSIN × OpenAI hackathon. The Chrome extension reads a selected tab’s audio and video while a local service checks the spoken claim and visible label against reviewed Thai records.

## Live Chrome extension

Download and extract the [repository ZIP](https://github.com/Realkai1221/ThaiCodexHackathon/archive/refs/heads/main.zip), or use a local clone. Open its root folder in a terminal.

1. **Start the local analyzer.** Follow the [setup commands](analyzer/README.md) from the repository root and leave its terminal running. The first start downloads the speech model. Check that [analyzer health](http://127.0.0.1:8765/health) reports `ready`.
2. **Load the extension in desktop Chrome 116 or newer.** Open `chrome://extensions`, enable **Developer mode**, choose **Load unpacked**, and select the **extension** folder containing `manifest.json`.
3. **Enable it on a stream.** Play a Thai-language stream in a regular website tab. Open **เช็กก่อนซื้อ · Check before buying** from the Chrome toolbar and select **Start checking this tab**. You can close the popup. The stream stays audible and a finding appears over the video when evidence is available.
4. **Inspect or stop.** Open a sign for the explanation, the original source when available, and Thai read-aloud on systems with a locally installed Thai voice. Choose **Stop checking** to end capture. Navigating away or closing the selected tab also ends the session.

The browser captures short overlapping audio windows and visible frames. Speech recognition, OCR and matching run on your computer. The first evidence collection covers the Planty Life joint-treatment warning and SARA’s registered ingredient and strength. A confirmation applies only to those fields. Unclear audio, unreadable labels, fast cuts and claims outside this collection can lead to a missed or inconclusive check.

Chrome grants tab capture when you invoke the extension on a tab. [Chrome tab capture documentation](https://developer.chrome.com/docs/extensions/reference/api/tabCapture)

Teammates on macOS can check their analyzer installation with `python tests/check-live-analyzer.py` in the activated environment. The [six-case check](tests/check-live-analyzer.py) generates Thai speech locally and sends it with product-card images through the same endpoint Chrome uses.

### Check a transcript or written ad

Open **ตรวจข้อความ · Check text** in the toolbar popup. Paste a transcript, promotional text, or both. If you can identify the product, enter its name. Select **Check text** to see Thai and English explanations, any matching official alert, and applicable regulatory guidance. You can use this while stream monitoring is off.

The popup sends the form to `/analyze/text` on the main analyzer at port `8765`. Text checks use GPT‑4.1 mini by default, so set `OPENAI_API_KEY` in the analyzer environment before starting the service. To rehearse with local rules, start it with `TEXT_ANALYSIS_MODE=local_rules python -m analyzer.server`. Try `ครีมตัวนี้รักษาโรคข้อได้` with `Planty Life` as the product name. [Text API setup](analyzer/TEXT_API.md)

## Prerecorded player

**[Play on GitHub Pages](https://realkai1221.github.io/ThaiCodexHackathon/)** · [Download the offline demo](https://github.com/Realkai1221/ThaiCodexHackathon/archive/refs/heads/main.zip)

**Presenting to judges?** The [62-second widescreen pitch video](https://raw.githubusercontent.com/Realkai1221/ThaiCodexHackathon/main/dist/media/presentation.mp4) includes the Thai sales audio, English narration, captions and all three findings. It plays as a standalone MP4. The [portrait sales clip](dist/media/demo.mp4) is the footage used by the interactive player.

## Run the interactive demo

Download the repository, open `dist/index.html` in a browser, and select **Play demo**. Monitoring starts enabled. The clip, evidence records, subtitles and Thai explanations are bundled. The original government source links open online.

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

The player lives in `dist/index.html`, `dist/styles.css` and `dist/player.js`. After changing cue times or evidence, run the playback checks with Node.js.

```sh
node --test tests/playback.test.cjs
```

The demo uses the [Planty Life alert](https://www.antifakenewscenter.com/ผลิตภัณฑ์สุขภาพ/planty-life/) and the [Thai FDA SARA record](https://ndi.fda.moph.go.th/drug_detail/index/?rcno=4300821&rctype=1A&register=MUEgODIxLzQz). The original idea came from the [October livestream warning](https://cemc.fda.moph.go.th/press-release/324).
