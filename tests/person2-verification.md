# Person 2 verification · 28 November 2026

## Run conditions

Desktop Chrome for Testing 158.0.8127.88 on macOS, in a separate profile. A toolbar click authorized capture of the selected tab. The local service used the Thai-tuned speech model and Apple Vision OCR. These were engineering checks. Comprehension by older Thai viewers still needs a test with those viewers.

The original verification included 13 analyzer tests, 10 Node tests and six end-to-end checks with fresh Thai audio and label images. The accessibility follow-up below adds regression coverage for retention, shortcuts and Thai wording.

## Controlled observations

| Test | Observed result |
| --- | --- |
| Start and stop from the Chrome toolbar | The tab’s audio reached the running playback graph (sample peak 0.362). Stop released tab capture and closed the offscreen recorder. Speaker loudness was not measured. |
| Visible Planty Life card and an affirmative spoken arthritis claim | A warning appeared automatically. In one controlled trial, speech ended at 3.86 seconds and the sign appeared at 8.61 seconds, a delay of 4.75 seconds. |
| Inspect a finding | The Thai-labelled control opened the explanation. The dated source link opened the official Planty Life page in a new tab. |
| Thai read-aloud and seek | Chrome used the installed Kanya voice. For 4.2 seconds of read-aloud, there were zero active audio recorders and no new findings. Seeking the video stopped speech and cleared the old sign. |
| Product switch during read-aloud | Changing the product card during Kanya playback cleared the previous warning and stopped the voice within 0.42 seconds in one trial. The video kept playing. |
| Other signs and ordinary speech | Chrome showed the SARA ingredient-and-strength match and an amber sign for a sustained obscured label. Price and negated treatment recordings stayed quiet. |
| Processor busy or unavailable | The current version retains a valid finding while the analyzer is busy and shows the waiting message once no current finding remains. The deadline still runs. Blocking the local endpoint visibly stopped monitoring and released capture. |
| Shared MP4 input | The generated 32-second MP4 contained the printed Planty Life label and three spoken arthritis claims. The shared checker was quiet on 0–4 seconds and returned the official warning on 4–10.5, 12–18.5 and 22–28.5 seconds. The extension displayed the warning during playback of that same MP4 in a normal HTTP tab. Navigating away ended capture. |

In the original build, at 756 × 413 CSS pixels, the expanded panel included the quote, source, Thai Listen button and Stop control. The bottom of Listen was measured at 348 pixels. This earlier screenshot came from the controlled synthetic clip.

![Expanded Thai warning on the synthetic Planty Life test card, with source and Listen in Thai visible](person2-warning.png)

## Keyboard and zoom follow-up

On the earlier `af76f3d` build, an independent keyboard check found that finishing Listen removed the warning and moved focus to the page body. We reproduced this by playing a single spoken claim followed by silence. The repeated-claim MP4 could hide the issue. To repeat this test, use the [single-claim fixture option](../README.md#use-the-same-mp4-for-chrome-and-clip-uploads).

All 14 updated JavaScript tests and 13 analyzer tests passed. Both official sources now expose a Thai display name alongside the original source title and ISO date.

| Scenario | Observed after the fix in desktop Chrome |
| --- | --- |
| One warning, then Listen and silence | After 12.7 seconds of Kanya speech, the panel remained open and Listen retained focus. At the original evidence deadline the panel closed and focus returned to its toggle. Four quiet windows at 200% zoom did not replace the warning. |
| Focus had moved back to the website | When the finding expired, focus stayed on the viewer's chosen website control. |
| Focus and Stop shortcuts | With another tab selected, **Option+Shift+K** returned to the monitored tab and focused its sign. **Option+Shift+X** released capture. Chrome exposes the assigned keys in the popup. |
| Embedded video and font sizes | On the test page with a 560 × 280 CSS-pixel video, the open warning covered 0% of the visible video at 100% zoom and about 42% at 200% zoom (640 × 400 viewport). The open SARA finding covered 46% at 200%. Placement depends on available space. The English sign line measured 14 CSS pixels and Stop measured 15. |
| Changing zoom while reading | Going from 100% to 200% and back preserved the finding, open panel, Listen focus and original deadline. When the clip subsequently switched to another product without a seek, the sign cleared 0.31 seconds after the change in this trial. |
| Green sign and source | The collapsed sign named paracetamol and 500 mg in Thai and English. The expanded panel showed the Thai FDA registration and the date **30 มิถุนายน 2568**. The read-aloud text uses the full Thai words for five hundred milligrams. |

![Keyboard focus on the green sign beside the synthetic SARA test video, with the Thai source and date visible](person2-green-keyboard.png)

### Still to test with a person

Show an older Thai-speaking viewer the collapsed green sign before explaining it. Ask **“จากป้ายนี้ คุณเข้าใจว่าเขาตรวจสอบอะไรแล้วบ้าง?”** (What do you understand has been checked?). Let them play the Thai explanation, then ask **“เมื่อกี้ได้ยินว่าอย่างไร มีคำไหนฟังยากบ้าง?”** (What did you hear? Which words were hard to understand?). Record their own words. The browser checks above verify playback and wording. The viewer's interpretation and Kanya’s intelligibility remain open.

## Live Thai shopping broadcast

On 28 November 2026 at 18:24:48 Bangkok time (11:24:48 UTC), SHOP CH Thailand’s player was at the live edge and decoded hundreds of moving frames. The on-screen offer showed THETA Body Clean Soap Refill, 1,000 ml, item 147512, ฿1,190. At 18:25:16 the analyzer returned HTTP 200 with state `quiet`. Its OCR read the brand, product name and refill size. Its transcript included “บริสุทธิ์มาก” (“very pure”). The checker had no applicable official record for that statement and product, and displayed no medical verdict. [SHOP CH Thailand broadcast](https://www.youtube.com/watch?v=p1Xin16BMIs)

There was no covered treatment or dosage claim from which to measure warning latency. The player subsequently buffered and showed a playback error. To keep this trial independent of the controlled Chrome tests, its local analyzer used port 8766. The capture and evidence rules were the same. The team retained the test observations and did not archive the commercial stream.

The [instructions for generating and playing the same MP4](../README.md#use-the-same-mp4-for-chrome-and-clip-uploads) are available to both developers. The API integration tests exercise the installed and missing upload paths with a temporary page and router. Joint sign-off requires a run through Person 1’s actual upload implementation after it lands.
