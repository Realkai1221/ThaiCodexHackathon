# Final rehearsal · 28 November 2026

[Play or download the SARA backup (16 seconds)](sara-live-rehearsal.mp4?raw=true)

| Original YouTube ad | Player setup | First visible sign on the YouTube clock |
| --- | --- | --- |
| [SARA](https://www.youtube.com/watch?v=lj_NlmjHyXw), run 1 | Theater, 1080p, 1× | Green at 0:09.83 |
| SARA, run 2 | Theater, 1080p, 1× | Green at 0:09.87 |
| [Planty Life](https://www.youtube.com/watch?v=k1E4TUoaJWg), one monitored run | Standard player, 720p, 1× | Miss. The sign stayed in monitoring state through 0:44.75. YouTube then displayed a playback error. |

Both SARA runs started monitoring while paused at 0:00, with sound on. The player reported 1920×1080 throughout playback. The timestamps are the first observations of the rendered green sign; the previous samples at 0:09.74 and 0:09.78 still showed monitoring. Both runs reached the end of the ad.

The backup is one continuous excerpt of run 2 with the original tab audio. The ad pauses after green appears. At 0:12–0:15 in the exported MP4, the panel shows “SaRa PARACETAMOL TABLETS 500 mg” and Thai FDA registration **1A 821/43**. [Thai FDA registry entry](https://ndi.fda.moph.go.th/drug_detail/index/?rcno=4300821&rctype=1A&register=MUEgODIxLzQz)

Planty also started monitoring at 0:00. No red panel appeared, so its official-source click remains unverified in this rehearsal. An earlier cue was retried before monitoring began. [Monitored run](rehearsal-evidence/planty-missed-run.mp4?raw=true) · [YouTube error with the monitor still visible](rehearsal-evidence/planty-youtube-error.png)

The analyzer and unpacked extension came from the same [GitHub main commit](https://github.com/Realkai1221/ThaiCodexHackathon/commit/0e3a650bbe7a7d56d2065b3452cb4edde2714de6). The rehearsal used the available Apple Silicon Mac, Apple Vision and headless desktop Chrome for Testing 158 with a fresh profile per run. Chrome routed the analyzer's loopback requests to port 18865 so the existing service could keep running.
