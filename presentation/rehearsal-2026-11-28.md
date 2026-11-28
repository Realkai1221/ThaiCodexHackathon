# Final rehearsal · 28 November 2026

[Play or download the SARA backup (16 seconds)](sara-live-rehearsal.mp4?raw=true)

| Original YouTube ad | Player setup | First visible sign on the YouTube clock |
| --- | --- | --- |
| [SARA](https://www.youtube.com/watch?v=lj_NlmjHyXw), run 1 | Theater, 1080p, 1× | Green at 0:09.83 |
| SARA, run 2 | Theater, 1080p, 1× | Green at 0:09.87 |
| [Planty Life](https://www.youtube.com/watch?v=k1E4TUoaJWg), one monitored run | Standard player, 720p, 1× | Miss. The sign stayed in monitoring state through 0:44.75. YouTube then displayed a playback error. |

Both SARA runs started monitoring while paused at 0:00, with sound on. The player reported 1920×1080 throughout playback. The timestamps are the first observations of the rendered green sign; the previous samples at 0:09.74 and 0:09.78 still showed monitoring. Both runs reached the end of the ad.

The backup is one continuous excerpt of run 2 with the original tab audio. The ad pauses after green appears. At 0:12–0:15 in the exported MP4, the panel shows “SaRa PARACETAMOL TABLETS 500 mg” and Thai FDA registration **1A 821/43**. [Thai FDA registry entry](https://ndi.fda.moph.go.th/drug_detail/index/?rcno=4300821&rctype=1A&register=MUEgODIxLzQz)

The 720p Planty run also started monitoring at 0:00. No red panel appeared on that run. An earlier cue was retried before monitoring began. [Monitored run](rehearsal-evidence/planty-missed-run.mp4?raw=true) · [YouTube error with the monitor still visible](rehearsal-evidence/planty-youtube-error.png)

The analyzer and unpacked extension came from the same [GitHub main commit](https://github.com/Realkai1221/ThaiCodexHackathon/commit/0e3a650bbe7a7d56d2065b3452cb4edde2714de6). The rehearsal used the available Apple Silicon Mac, Apple Vision and headless desktop Chrome for Testing 158 with a fresh profile per run. Chrome routed the analyzer's loopback requests to port 18865 so the existing service could keep running.

## Planty follow-up at 1080p

The **red sign first appeared at 0:03.63** on the original ad’s YouTube clock in theater mode. Monitoring started while paused at 0:00. The sign still showed monitoring at 0:03.55. Playback paused at 0:03.64, and clicking the red sign opened the panel with the printed quote “จะเสริมเนื้อเยื่อกระดูกและ กระดูกอ่อน”. [Watch the continuous 15-second tab recording](rehearsal-evidence/planty-1080p-theater.mp4?raw=true)

Clicking the panel’s source link opened a new tab. Thailand’s Anti-Fake News Center returned HTTP 200 and displayed its Planty Life article dated 24 November 2026. The article names the Thai FDA as the agency that checked the claim. [Source tab after the click](rehearsal-evidence/planty-1080p-official-source.png) · [Official article](https://www.antifakenewscenter.com/ผลิตภัณฑ์สุขภาพ/planty-life/)

| 1080p attempt | Monitoring start | Player | Result on the YouTube clock |
| --- | --- | --- | --- |
| 1 | 0:00 | Standard | No red sign through 0:42.86, then a [YouTube playback error](rehearsal-evidence/planty-1080p-miss-from-0.jpg). |
| 2 | 0:05 | Standard | No red sign through 0:46.73, then a [YouTube playback error](rehearsal-evidence/planty-1080p-miss-from-5.jpg). |
| 3 | 0:00 | Theater | Red printed-claim warning at 0:03.63. The official source opened. |
| 4 | 0:00 | Theater | Red printed-claim warning at **0:01.85**. The official source opened again. [Watch the 13-second repeat](rehearsal-evidence/planty-1080p-theater-repeat.mp4?raw=true) |

On the repeat, the extension still showed monitoring at 0:01.77 on the YouTube clock. The same red warning was visible at 0:01.85, **1.78 seconds earlier** than on the first theater run. The recording shows the ad playing, the warning appearing, and the open panel with the printed Thai quote.

All four attempts used the same checkout and selected **1080p HD** in YouTube. Player samples confirmed 1920×1080 at normal speed with sound enabled at the start. Both theater runs used a separate analyzer on port 18866 with the presentation laptop’s speech-model configuration.
