"""Connect the separately delivered upload page and clip router to the shared app."""

from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.staticfiles import StaticFiles


CLIP_PATH = "/api/clips/analyze"
MAX_CLIP_BYTES = 2 * 1024 * 1024 * 1024
UPLOAD_DIR = Path(__file__).resolve().parent.parent / "web" / "upload"


class FreshStaticFiles(StaticFiles):
    """Ask browsers to revalidate, so a pulled update shows without a hard reload."""

    async def get_response(self, path, scope):
        response = await super().get_response(path, scope)
        response.headers["Cache-Control"] = "no-cache"
        return response


def mount_upload(app: FastAPI, directory: Path = UPLOAD_DIR):
    try:
        from .clips import router
    except ModuleNotFoundError as exc:
        if exc.name != f"{__package__}.clips":
            raise

        @app.post(CLIP_PATH)
        async def clip_route_pending():
            raise HTTPException(503, "The clip-processing component is not installed on this analyzer.")
    else:
        app.include_router(router)

    if (directory / "index.html").is_file():
        app.mount("/upload", FreshStaticFiles(directory=directory, html=True), name="upload")
    else:
        @app.get("/upload")
        @app.get("/upload/")
        async def upload_page_pending():
            raise HTTPException(503, "The upload webpage is not installed on this analyzer.")
