# Present the Planty Life YouTube check

[Download the spoken-warning recording (22 seconds)](planty-life-spoken-warning.mp4?raw=true) · [Download the printed-warning recording (7 seconds)](planty-life-printed-warning.mp4?raw=true)

Both recordings show the extension checking the publisher’s original Thai ad in desktop Chrome. The audio, warning and details panel were captured together. The red warning concerns the advertised treatment claim. The panel links to the Thai FDA findings published by Thailand’s Anti-Fake News Center. [Official findings](https://www.antifakenewscenter.com/ผลิตภัณฑ์สุขภาพ/planty-life/)

## Set up the presentation laptop

The demonstrated setup used macOS with Apple Vision, Python 3.12, Apple Command Line Tools and desktop Chrome 116 or newer. The stylized logo reader used in these runs relies on Apple Vision.

1. Download and extract the [presentation build](https://github.com/Realkai1221/ThaiCodexHackathon/archive/refs/heads/codex/youtube-presentation.zip). Keep the extension and analyzer from the same download.
2. Open a terminal in the extracted folder containing `README.md`, `extension` and `analyzer`. If Apple Command Line Tools are missing, run `xcode-select --install` and finish the installer. Start the analyzer with these commands.

   ```sh
   python3.12 -m venv analyzer/.venv
   source analyzer/.venv/bin/activate
   python -m pip install -r analyzer/requirements.txt
   python -m analyzer.server
   ```

3. Leave the terminal running. The first launch downloads the Thai speech model (about 485 MB). Open the [analyzer status](http://127.0.0.1:8765/health) and look for `"status":"ready"`, `"ocr":"Apple Vision"` and `"printedClaims":true`. If port 8765 is already in use by an earlier copy, stop that analyzer in its terminal with Ctrl+C, then start this copy.
4. In Chrome, open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked**, and select the extracted **extension** folder containing `manifest.json`. Pin **เช็กก่อนซื้อ · Check before buying** to the toolbar. If an older copy is enabled, switch it off before the demo.

## Run the same check

| Show the judges | Where to start | What to expect |
| --- | --- | --- |
| The narrator’s treatment claim | Open the [original ad at 0:05](https://www.youtube.com/watch?v=k1E4TUoaJWg&t=5s) and pause at **0:05**. Choose **Start checking this tab** in the extension, then play with sound. | In two rehearsals the red spoken-claim warning appeared at **0:22 on the YouTube clock**. Click it to show the Thai transcript about joint pain and bone disease, the explanation and the dated official source. |
| A quicker visual check | Open the [same ad from the beginning](https://www.youtube.com/watch?v=k1E4TUoaJWg), pause at **0:00**, start checking the tab, then play. | In two rehearsals the warning appeared near **0:03**. The panel quotes the printed Thai claim about strengthening bone tissue and cartilage, read from two separate frames. |

Click **Stop checking** before switching between rehearsals. If YouTube plays a preroll, wait for the Planty Life video before cueing it. Timing varies with the laptop and playback. The recordings above can be played offline.
