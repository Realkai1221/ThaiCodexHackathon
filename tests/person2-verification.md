# Person 2 verification · 28 November 2026

## Run conditions

Desktop Chrome for Testing 158.0.8127.88 on macOS, in a separate profile. A toolbar click authorized capture of the selected tab. The local service used the Thai-tuned speech model and Apple Vision OCR. These were engineering checks. Comprehension by older Thai viewers still needs a test with those viewers.

All 13 analyzer tests and 10 Node tests passed. All six end-to-end analyzer checks passed with fresh Thai audio and label images: price, denial, official warning, registered label detail, unfamiliar product and a product switch.

## Controlled observations

| Test | Observed result |
| --- | --- |
| Start and stop from the Chrome toolbar | The tab’s audio reached the running playback graph (sample peak 0.362). Stop released tab capture and closed the offscreen recorder. Speaker loudness was not measured. |
| Visible Planty Life card and an affirmative spoken arthritis claim | A warning appeared automatically. In one controlled trial, speech ended at 3.86 seconds and the sign appeared at 8.61 seconds, a delay of 4.75 seconds. |
| Inspect a finding | The Thai-labelled control opened the explanation. The dated source link opened the official Planty Life page in a new tab. |
| Thai read-aloud and seek | Chrome used the installed Kanya voice. For 4.2 seconds of read-aloud, there were zero active audio recorders and no new findings. Seeking the video stopped speech and cleared the old sign. |
| Product switch during read-aloud | Changing the product card during Kanya playback cleared the previous warning and stopped the voice within 0.42 seconds in one trial. The video kept playing. |
| Other signs and ordinary speech | Chrome showed the SARA ingredient-and-strength match and an amber sign for a sustained obscured label. Price and negated treatment recordings stayed quiet. |
| Processor busy or unavailable | A controlled HTTP 429 cleared a green sign and showed a Thai waiting message. Checking resumed on a later window. Blocking the local endpoint visibly stopped monitoring and released capture. |
| Shared MP4 input | The generated 32-second MP4 contained the printed Planty Life label and three spoken arthritis claims. The shared checker was quiet on 0–4 seconds and returned the official warning on 4–10.5, 12–18.5 and 22–28.5 seconds. The extension displayed the warning during playback of that same MP4 in a normal HTTP tab. Navigating away ended capture. |

At a viewport of 756 × 413 CSS pixels, the expanded panel included the quote, source, Thai Listen button and Stop control. The bottom of Listen was measured at 348 pixels. This screenshot came from the controlled synthetic clip.

![Expanded Thai warning on the synthetic Planty Life test card, with source and Listen in Thai visible](person2-warning.png)

## Live Thai shopping broadcast

On 28 November 2026 at 18:24:48 Bangkok time (11:24:48 UTC), SHOP CH Thailand’s player was at the live edge and decoded hundreds of moving frames. The on-screen offer showed THETA Body Clean Soap Refill, 1,000 ml, item 147512, ฿1,190. At 18:25:16 the analyzer returned HTTP 200 with state `quiet`. Its OCR read the brand, product name and refill size. Its transcript included “บริสุทธิ์มาก” (“very pure”). The checker had no applicable official record for that statement and product, and displayed no medical verdict. [SHOP CH Thailand broadcast](https://www.youtube.com/watch?v=p1Xin16BMIs)

There was no covered treatment or dosage claim from which to measure warning latency. The player subsequently buffered and showed a playback error. To keep this trial independent of the controlled Chrome tests, its local analyzer used port 8766. The capture and evidence rules were the same. The team retained the test observations and did not archive the commercial stream.

The [instructions for generating and playing the same MP4](../README.md#use-the-same-mp4-for-chrome-and-clip-uploads) are available to both developers. The API integration tests exercise the installed and missing upload paths with a temporary page and router. Joint sign-off requires a run through Person 1’s actual upload implementation after it lands.
