"""Refresh the files served by the public real-ad demo using the analyzer environment."""
from pathlib import Path
from shutil import copyfile

import av


ROOT = Path(__file__).resolve().parents[1]
PUBLIC = ROOT / "dist/examples"


def poster(clip, seconds, destination):
    with av.open(str(clip)) as video:
        for frame in video.decode(video=0):
            if frame.time is not None and frame.time >= seconds:
                image = frame.to_image()
                image.thumbnail((1080, 720))
                image.save(destination, quality=88)
                return
    raise ValueError(f"No frame at {seconds} seconds in {clip.name}")


if __name__ == "__main__":
    PUBLIC.mkdir(exist_ok=True)
    # The static upload page shares the local checker's controls and sample clips.
    source = ROOT / "web/upload"
    for path in [*source.glob("*.js"), *source.glob("*.css"), *source.glob("media/*.mp4"), *source.glob("media/*.jpg")]:
        dest = ROOT / "dist/upload" / path.relative_to(source)
        dest.parent.mkdir(parents=True, exist_ok=True)
        copyfile(path, dest)
    for name in ("planty-1080p-official-source.png", "planty-1080p-theater.mp4"):
        copyfile(ROOT / "presentation/rehearsal-evidence" / name, PUBLIC / name)
    for name, seconds in (("planty", 1.55), ("sara", 5.1)):
        clip = ROOT / f"web/upload/media/{name}-ad.mp4"
        copyfile(clip, PUBLIC / clip.name)
        poster(clip, seconds, PUBLIC / f"{name}-ad.jpg")
        for path in (ROOT / f"tests/pre-demo/{name}-ad-report.json", ROOT / f"presentation/{name}-live-source.png"):
            copyfile(path, PUBLIC / path.name)
    for path in (ROOT / "web/upload/language.js", ROOT / "presentation/planty-life-spoken-warning.mp4",
                 ROOT / "presentation/sara-live-rehearsal.mp4", ROOT / "presentation/vistra-tiktok-live.mp4",
                 ROOT / "presentation/vistra-tiktok-live.png", ROOT / "presentation/vistra-tiktok-buying-advice.mp4",
                 ROOT / "presentation/surekon-vistra-live-source-panel.png", ROOT / "presentation/surekon-vistra-live-source-check.mp4"):
        copyfile(path, PUBLIC / path.name)
    for name, seconds in (("planty-life-spoken-warning", 20), ("vistra-tiktok-buying-advice", 25)):
        poster(PUBLIC / f"{name}.mp4", seconds, PUBLIC / f"{name}.jpg")
