# เช็กก่อนซื้อ · Check before buying

A Thai-language shopping-stream demo for the TSIN × OpenAI hackathon. Play a 46-second sales reenactment and watch the evidence change as the seller moves from a cream to a medicine packet to an unidentified jar.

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

## How the prototype works

The film is an AI-generated photographic reenactment with camera movement and synthetic Thai speech. Its transcript and visible label details are annotated in advance. As the video plays, the browser compares the observations available at the current playback time with two reviewed official records. The green sign covers only the named label fields. Automatic speech recognition, OCR and integration with third-party livestreams are proposed next steps in the [team brief](agent.md).

The player lives in `dist/index.html`, `dist/styles.css` and `dist/player.js`. After changing cue times or evidence, run the playback checks with Node.js.

```sh
node --test tests/playback.test.cjs
```

The demo uses the [Planty Life alert](https://www.antifakenewscenter.com/ผลิตภัณฑ์สุขภาพ/planty-life/) and the [Thai FDA SARA record](https://ndi.fda.moph.go.th/drug_detail/index/?rcno=4300821&rctype=1A&register=MUEgODIxLzQz). The original idea came from the [October livestream warning](https://cemc.fda.moph.go.th/press-release/324).
