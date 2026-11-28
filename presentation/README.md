# SureKon presentation recordings

## Planty Life on YouTube

[Download the spoken-warning recording (22 seconds)](planty-life-spoken-warning.mp4?raw=true) · [Download the printed-warning recording (7 seconds)](planty-life-printed-warning.mp4?raw=true)

Both recordings show the extension checking the publisher’s original Thai ad in desktop Chrome. The audio, warning and details panel were captured together. The red warning concerns the advertised treatment claim. The panel links to the Thai FDA findings published by Thailand’s Anti-Fake News Center. [Official findings](https://www.antifakenewscenter.com/ผลิตภัณฑ์สุขภาพ/planty-life/)

## Vistra on TikTok LIVE

On 28 November 2026 during VistraOfficial’s Thai livestream, the seller discussed taking supplements with food. About 12 seconds after capture started, SureKon automatically displayed **ยังยืนยันไม่ได้ · Unable to verify**. The viewer opened the sign to see the Thai words heard, the label text, and Thai FDA food record **13-1-00449-5-0241**. The registered name includes “Plus”. The footage did not establish the precise variant, the claimed benefit or the authenticity of the package. Thirteen windows returned amber. A later, less legible label prompted a safety-notice search with zero hits. [Thai FDA food record](https://porta.fda.moph.go.th/FDA_SEARCH_ALL/PRODUCT/FRM_PRODUCT_FOOD.aspx?fdpdtno=1310044950241)

In the 12-second excerpt the sign appears around **0:07.5** and the viewer opens it around **0:07.8**. A second live test showed the same linked amber finding from the visible label after about 16 seconds, with no transcribed health claim in those windows. [Play the live-source check](surekon-vistra-live-source-check.mp4?raw=true) · [Open the evidence panel at full size](surekon-vistra-live-source-panel.png?raw=true)

### Earlier field checks

At 22:06 Bangkok time on 28 November 2026, an earlier build showed **“ถ้าจะซื้อ รอให้แน่ใจก่อน · Buying? Wait for evidence.”** over VistraOfficial’s live sale. At **0:13** we open the sign. It tells shoppers to show a pharmacist the label and the seller’s claim before buying. All nine analyzer checks returned no finding about the product or its advertised benefit.

[Download the buying-advice recording (43 seconds, MP4)](vistra-tiktok-buying-advice.mp4?raw=true) · [Get the tested extension build](https://github.com/Realkai1221/ThaiCodexHackathon/archive/b0f0d499efdfd38dcc74cfa97fb755ba81beb114.zip)

On 28 November 2026 at 21:56 Bangkok time, VistraOfficial was promoting magnesium bisglycinate. SureKon picked up the Thai word “แม็กนีเซียม” (magnesium) and read “VISTRA” on screen. All nine checks kept the indicator on **กำลังตรวจสตรีม · Monitoring this tab**. The clip shows monitoring without a product verdict. [Seller’s live channel](https://www.tiktok.com/@vistraofficial/live)

[Download the TikTok LIVE recording (46 seconds)](vistra-tiktok-live.mp4?raw=true) · [Download the slide screenshot (PNG)](vistra-tiktok-live.png?raw=true)

A second check of the same live channel started at 21:59 Bangkok time. During 65 seconds of playback, all 14 completed audio-window checks returned `quiet`. The on-screen control stayed at **กำลังตรวจสตรีม**. A separate transcription of a 20-second sample captured discussion of sleep and relaxation. The live checker gave no verdict on those claims.

## SARA on YouTube

The rehearsal recording shows the green label match and Thai FDA registration in the open panel. [Play the 16-second recording](sara-live-rehearsal.mp4?raw=true) · [Read the rehearsal results](rehearsal-2026-11-28.md)

## Set up the presentation laptop

The demonstrated setup used macOS with Apple Vision, Python 3.12, Apple Command Line Tools and desktop Chrome 116 or newer. The stylized logo reader used in these runs relies on Apple Vision.

1. Download and extract the [presentation build](https://github.com/Realkai1221/ThaiCodexHackathon/archive/refs/heads/main.zip). Keep the extension and analyzer from the same download.
2. Open a terminal in the extracted folder containing `README.md`, `extension` and `analyzer`. If Apple Command Line Tools are missing, run `xcode-select --install` and finish the installer. Start the analyzer with these commands.

   ```sh
   python3.12 -m venv analyzer/.venv
   source analyzer/.venv/bin/activate
   python -m pip install -r analyzer/requirements.txt
   python -m analyzer.server
   ```

3. Leave the terminal running. The first launch downloads the Thai speech model (about 485 MB). Open the [analyzer status](http://127.0.0.1:8765/health) and look for `"status":"ready"`, `"printedClaims":true` and `"liveSources":true`. If an earlier copy is using port 8765, stop that analyzer in its terminal with Ctrl+C, then start this copy.
4. In Chrome, open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked**, and select the extracted **extension** folder containing `manifest.json`. Pin **ชัวร์ก่อน (SureKon)** to the toolbar. If an older copy is enabled, switch it off before the demo.

## Run the same check

| Show the judges | Where to start | What to expect |
| --- | --- | --- |
| The narrator’s treatment claim | Open the [original ad at 0:05](https://www.youtube.com/watch?v=k1E4TUoaJWg&t=5s) and pause at **0:05**. Choose **Start checking this tab** in the extension, then play with sound. | In two rehearsals the red spoken-claim warning appeared at **0:22 on the YouTube clock**. Click it to show the Thai transcript about joint pain and bone disease, the explanation and the dated official source. |
| A quicker visual check | Open the [same ad from the beginning](https://www.youtube.com/watch?v=k1E4TUoaJWg), pause at **0:00**, start checking the tab, then play. | In two rehearsals the warning appeared near **0:03**. The panel quotes the printed Thai claim about strengthening bone tissue and cartilage, read from two separate frames. |
| The SARA ingredient and strength | Open the [original Thai SARA ad](https://www.youtube.com/watch?v=lj_NlmjHyXw). Use theater mode, select **Settings → Quality → 1080p**, pause at **0:00**, start checking the tab, then play at normal speed. | Around **0:10** the green sign identified the printed paracetamol 500 mg per tablet. Pause on the sign if you want more reading time. Open the panel to see the original label wording and registration **1A 821/43**. [Thai FDA registry](https://ndi.fda.moph.go.th/drug_detail/index/?rcno=4300821&rctype=1A&register=MUEgODIxLzQz) |

On the integrated release, the Planty warning appeared at **0:04.3** in the standard player and the SARA match at **0:10.0** in theater mode. Both ads were playing at normal speed. With YouTube on Auto, some runs missed the brief SARA pack shot. A smaller or compressed image can make the printed dose unreadable. The green sign covers the label's ingredient and strength. The red sign covers the specific treatment claim. The checker samples the playing tab and compares it with the reviewed records. The video URL and playback time do not select a result.

The captured panels show the quoted evidence and the source that appeared during playback. [Planty Life warning](planty-live-source.png) · [SARA label match](sara-live-source.png)

Click **Stop checking** before switching between rehearsals. If YouTube plays a preroll, wait for the requested video before cueing it. Timing varies with the laptop and playback. The recordings above can be played offline.
