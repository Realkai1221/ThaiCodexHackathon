# Local stream analyzer

The Chrome extension sends a short recording of the selected tab with images from the beginning and end of the recording to this service on your computer. A Thai-tuned Whisper model transcribes the speech. Apple Vision or Tesseract reads the visible label at both ends. The checker compares reviewed claims and lot alerts, and can look up unfamiliar health products in official Thai sources.

## Run from the repository root

Use Python 3.11 or 3.12. On macOS, install Apple's Command Line Tools if needed (`xcode-select --install`). Linux users can install `tesseract-ocr` and `tesseract-ocr-eng` with their package manager. Thai OCR data (`tesseract-ocr-tha`) adds Thai-script recognition. The reference products have identifiers in Latin lettering.

```sh
python3.12 -m venv analyzer/.venv
source analyzer/.venv/bin/activate
python -m pip install -r analyzer/requirements.txt
python -m analyzer.server
```

The first launch downloads approximately 485 MB of public Thai-tuned model weights and a multilingual tokenizer. Later launches can reuse their cache. To use a predownloaded model, set `THAI_WHISPER_MODEL` to a faster-whisper model directory containing its weights, configuration, vocabulary and tokenizer. Installations and the initial download need internet access. Media inference runs locally, and the service keeps no capture archive or transcript history. [Thai model conversion](https://huggingface.co/Thaweewat/whisper-th-small-ct2) · [Original Thonburian Whisper model](https://huggingface.co/biodatlab/whisper-th-small-combined)

The service listens on `127.0.0.1:8765`. Wait for Uvicorn's startup message. On Windows, use a Python version with faster-whisper wheels, activate the virtual environment with `analyzer\.venv\Scripts\activate`, and ensure Tesseract is on PATH.

## Check the service

```sh
curl http://127.0.0.1:8765/health
curl -F 'audio=@segment.webm;type=audio/webm' -F 'startFrame=@start.jpg;type=image/jpeg' -F 'frame=@end.jpg;type=image/jpeg' http://127.0.0.1:8765/analyze
python -m unittest discover -s analyzer -v
```

The endpoint accepts one independently decodable WebM audio segment (up to 15 seconds / 6 MiB) and two JPEGs (up to 2 MiB each). It returns `quiet`, `warning`, `match` or `unknown` with Thai and English explanations and an applicable source. Recognition failures return a service error.

The extension checks for `liveSources: true` in the health response and sends the form field `liveSources=true` when it captures a visible video at both ends. In a continuous scene, the analyzer can search the official Thai FDA safety notices using a locally extracted product name or fetch a Thai FDA food record by its formatted serial. A reviewed Vistra name variant can locate a candidate food record. The official page supplies the record fields. Searches are bounded, briefly cached and receive only the short identifier. Audio, images and transcripts stay on the device during automatic checks. [Thai FDA safety notices](https://safetyalert.fda.moph.go.th/) · [Vistra food record](https://porta.fda.moph.go.th/FDA_SEARCH_ALL/PRODUCT/FRM_PRODUCT_FOOD.aspx?fdpdtno=1310044950241)

An inconclusive live finding has `state: unknown`, `scope: live-product` and a `sourceStatus` describing the lookup. The panel distinguishes a related registration, possible safety notices, an empty search, unavailable service and insufficient product details. A narrow green food-registration result requires a complete statement of the number, the same serial and full registered name in both images, and an active official record. A registration alone cannot substantiate a benefit or authenticate a package. Ordinary prices or conversation with no detected health product stay quiet.

For an unnamed treatment claim, a Planty Life warning requires an affirmative transcription and the product label in both images. When a camera cut interrupts a sentence, the extension can also check a completed statement in which the speaker names Planty Life and the ending image corroborates the name. That warning quotes the spoken claim. [Planty Life alert](https://www.antifakenewscenter.com/ผลิตภัณฑ์สุขภาพ/planty-life/)

The extension checks visible advertising text independently through `POST /analyze/printed-claim`. It sends two JPEGs sampled from the visible player during the same scene. A warning requires the full product name and the same reviewed Thai treatment claim in both frames, and quotes the printed text. The macOS implementation reads Thai text and Latin lettering separately. Printed checks use their own worker so they can run while speech recognition is busy.

A green sign requires a standalone reading of the SARA ingredient and strength, the name in both images, and a matching ingredient, strength and registration number on the ending label. A second speech pass can clarify an ingredient spelling only after unprompted speech already contains the matching amount and unit. It uses a small list of ingredient names and cannot trigger a warning. A match confirms only those two spoken details. [SARA registration record](https://ndi.fda.moph.go.th/drug_detail/index/?rcno=4300821&rctype=1A&register=MUEgODIxLzQz)

The live visual endpoint `POST /analyze/printed-claim` also checks the SARA pack while the ad plays. It returns a `printed-label` match when two distinct frames each show the brand and paracetamol 500 mg per tablet. The panel quotes the printed field and links to the registration. Contradictory strengths or ingredients block a match. The visual worker runs alongside speech recognition. [SARA registration record](https://ndi.fda.moph.go.th/drug_detail/index/?rcno=4300821&rctype=1A&register=MUEgODIxLzQz)

The analyzer defers unfinished speech to leave room for a trailing Thai negation. A complete named statement between two pauses can be checked with the surrounding speech retained as context. Unclear speech, continuous background sound, obscured labels and product switches can delay or prevent a finding. For example, the tested Thai voice pronounced one joint-disease phrase as `โรคข้อ`, which Whisper transcribed as `รูปข้อ`. That wording produced an unverified result.

## Person 1 integration

The upload route calls the same checker as the Chrome extension. For each passage it samples the label every half second and immediately before the passage ends. A warning or match requires the sampled labels to support the same product throughout. A cut shorter than the sampling interval can fall between samples.

```python
finding = await request.app.state.checker.check_window(
    audio=webm_opus_bytes,
    start_frame=first_jpeg_bytes,
    end_frame=last_jpeg_bytes,
    interior_frames=interior_jpegs,
)
timed_finding = {**finding, "startMs": start_ms, "endMs": end_ms}
```

The [sample JSON](examples/window-warning.json) came from the running analyzer with synthetic Thai speech and a Planty Life label at both ends. `source` is null for quiet windows. An inconclusive live-source lookup can include its official URL. The returned `labelText` comes from the ending frame. The checker uses the starting frame internally to verify identity.

The clip caller waits up to 30 seconds for the shared inference slot. Chrome uses `wait=False` to skip a busy window. Both paths can return HTTP 429 with `Retry-After: 1`. Oversized media returns 413, malformed media returns 422, and a recognition failure returns 503. Mark the report incomplete if a window ultimately fails.

### Connect the upload page and router

1. Put the upload page at `web/upload/index.html` with relative asset URLs, such as `./upload.js`. Submit to the absolute path `/api/clips/analyze` on the same origin.
2. Export a FastAPI `APIRouter` named `router` from `analyzer/clips.py`. Register `@router.post("/api/clips/analyze")` with a multipart `video: UploadFile` parameter. Within the route, count the actual video bytes against `MAX_CLIP_BYTES` from `analyzer.upload_integration` (50 MiB), validate duration and tracks, and call the checker above.
3. Restart `python -m analyzer.server` after adding these components. The service discovers the router and serves the page and assets at [the local upload page](http://127.0.0.1:8765/upload/). A component that has not been delivered returns HTTP 503 with an installation message. The Chrome extension can run independently.

Browser clip requests must originate from the page on that same local service. The server admits up to 50 MiB plus 64 KiB for the multipart envelope on the clip route. The smaller per-segment limits and extension-origin policy still apply on `/analyze`. Run the analyzer test suite to exercise the wiring, including a test router and a temporary HTML page for the integration check.
