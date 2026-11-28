# Overlay keyboard and zoom check · 28 November 2026

This is an independent check of the extension's on-page sign (`extension/overlay.js`), using only the keyboard at 100% and 200% zoom. Round 1 tested `af76f3d`. Its findings were addressed in `3f55e56`, which round 2 re-tested. One timing issue remains.

## Run conditions

- **Code.** `extension/overlay.js` and `extension/copy.js` were copied byte for byte from `main` (round 1: `af76f3d`, round 2: `3f55e56`). No repository code was changed.
- **Browser.** Chromium 156.0.8078.100, the Claude desktop app's built-in browser, on macOS. Desktop Chrome was not available on the test machine, so the extension was not installed. [Person 2's verification](person2-verification.md) covers installation, tab capture and the analyzer in Chrome for Testing 158.
- **Method.** The overlay ran on a mock live-shop page with 27 focusable controls plus the video player's own controls. A stand-in for the extension runtime sent the `SHOW_STATE` messages that `background.js` and `offscreen.js` produce for each case: a new finding, a quiet window, read-aloud start and end, the 20-second expiry and `FOCUS_SIGN`. Findings used the analyzer's exact texts from `analyzer/evidence.py`.
- **Zoom.** 100% used a 1280×800 viewport. 200% used a 640×400 CSS viewport, which has the same layout as a 1280×800 window at 200%.
- **Input.** Keyboard only (Tab, Shift+Tab, Enter, Escape), plus the `focus-sign` command path. The Thai voice was Kanya (th-TH, local).

## Results

| Check | Round 1 · `af76f3d` | Round 2 · `3f55e56` |
| --- | --- | --- |
| Quiet audio window while the panel is open | Panel closed and the warning was removed | **Fixed.** Panel and warning stay |
| End of the Thai explanation | Warning removed, focus lost to the page body | **Fixed.** Warning stays and focus stays on Listen |
| 20-second expiry during the explanation | Not applicable | **Open.** The voice stops mid-sentence and the warning is removed. Focus stays on the sign |
| Reaching the sign by keyboard | 34 Tab presses on the test page, no shortcut | **Fixed.** Alt+Shift+K focuses the sign and Alt+Shift+X stops. The popup lists both. The sign is still last in Tab order |
| Focus when the panel closes | Lost to the page body after listening | **Fixed.** Returns to the sign |
| Collapsed green sign | "ข้อมูลตรงกับทะเบียนยา · Label detail matches" | **Fixed.** "พาราเซตามอล 500 มก. ตรงทะเบียน · Paracetamol 500 mg matches the record" |
| Sign position | Window corner, about 380 px from the video | **Fixed.** Top-right of the video |
| Open panel at 200% | Covered 47% of the window and 63% of the visible video | **Improved.** Compact layout covers 36% and 41%. Nothing is cut off |
| Text size | English line and Stop label 12 px | **Fixed.** English 14 px, Stop 15 px |
| Source label | English with an ISO date | **Fixed.** Thai label and Thai date, for example "24 พฤศจิกายน 2569" |
| Spoken text | Abbreviations "อย." and "มก." | **Fixed.** Read as "สำนักงานคณะกรรมการอาหารและยา" and "ห้าร้อยมิลลิกรัม" |
| Controls, focus rings, Enter and Escape, source link, Listen | Pass | Pass |

## Open issue: the 20-second expiry cuts the explanation

`offscreen.js` keeps a finding until 20 seconds after its audio window ended (`MAX_RESULT_AGE_MS`). The expiry check keeps running during read-aloud. In the harness, sending the expiry while Kanya was reading stopped the voice mid-sentence and replaced the warning with the monitoring state. Focus stayed on the sign.

Reading the Planty Life explanation took 12.8 seconds. The sign appears a few seconds after its window ends (4.75 seconds after the end of speech in Person 2's trial), so it stays visible for roughly 15 seconds. A viewer who presses Listen more than about 2–4 seconds after the sign appears will hear the explanation cut off, unless the seller repeats the claim. The shared test MP4 repeats the claim every 9 seconds, which refreshes the expiry and hides this.

**Suggested change.** Pause the expiry while the panel is open or the explanation is playing. Alternatively, start the 20 seconds when the sign is first shown.

## Minor

- Opening the panel moves the sign about 50 px sideways, because the position is recalculated for the taller box. Keeping the strip in place and moving only the panel would avoid the jump.

## Still needs a person

- An older Thai viewer's own words for what the green sign confirms.
- Whether Kanya's reading of each explanation is understandable.
- Whether the sign is noticed without prompting during a real stream.

## Screenshots

Round 2 · `3f55e56`

| | |
| --- | --- |
| ![Warning sign at the top-right of the video](overlay-check/r2-1-sign-near-video-100.jpg) | ![Open warning panel unchanged after a quiet window, with the Thai source label](overlay-check/r2-2-panel-stays-after-quiet-window-100.jpg) |
| The sign sits at the video's top-right at 100%. | The panel stays open after a quiet window. The source label is in Thai. |
| ![Sign back to monitoring after the expiry arrived during read-aloud](overlay-check/r2-3-expiry-ends-explanation-100.png) | ![Warning still shown after the explanation finished, with Listen focused](overlay-check/r2-4-warning-stays-after-listen-100.png) |
| **Open issue.** The expiry during read-aloud stopped the voice and removed the warning. | The warning stays after the explanation finishes, and Listen keeps focus. |
| ![Collapsed green sign naming paracetamol 500 mg](overlay-check/r2-5-green-collapsed-100.png) | ![Open green panel with the Thai registration source and date](overlay-check/r2-6-green-open-100.png) |
| The collapsed green sign names what matched. | The open green panel shows the Thai source and date. |
| ![Compact warning panel at 200 percent zoom](overlay-check/r2-7-warning-open-200.jpg) | |
| At 200%, the compact panel fits the window. The English text is collapsed under a disclosure. | |

Round 1 · `af76f3d`, for comparison

| | |
| --- | --- |
| ![Sign back to monitoring after a quiet window at 200 percent](overlay-check/r1-quiet-window-cleared-200.jpg) | ![Collapsed green sign that did not say what matched](overlay-check/r1-green-collapsed-100.png) |
| Before the fix, one quiet window closed the open warning. | Before the fix, the green sign didn't say what matched. |
