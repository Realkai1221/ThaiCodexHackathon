"""Local Chrome extension analyzer. Start from the repository root with python -m analyzer.server."""

import re
from contextlib import asynccontextmanager

import uvicorn
from fastapi import FastAPI, Form, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from starlette.concurrency import run_in_threadpool
from starlette.middleware.trustedhost import TrustedHostMiddleware

from .checker import MAX_AUDIO, MAX_FRAME, WindowChecker
from .recognition import LocalRecognizer
from .upload_integration import CLIP_PATH, MAX_CLIP_BYTES, UPLOAD_DIR, mount_upload


@asynccontextmanager
async def lifespan(app):
    # Startup completes only after both OCR and speech recognition are usable.
    app.state.checker = WindowChecker(await run_in_threadpool(LocalRecognizer))
    try:
        yield
    finally:
        await app.state.checker.close()


EXTENSION_ORIGIN = r"chrome-extension://[a-p]{32}"
PRINTED_CLAIM_PATH = "/analyze/printed-claim"


async def validate_upload(request: Request, call_next):
    origin = request.headers.get("origin")
    clip = request.url.path == CLIP_PATH
    if origin is not None:
        same_origin = origin == f"{request.url.scheme}://{request.url.netloc}"
        allowed = same_origin if clip else re.fullmatch(EXTENSION_ORIGIN, origin)
        if not allowed:
            return JSONResponse({"detail": "This origin cannot use this analyzer route."}, status_code=403)
    if request.method == "POST":
        length = request.headers.get("content-length", "")
        if not length.isdecimal():
            return JSONResponse({"detail": "Send a fixed-length upload."}, status_code=411)
        media_limit = {CLIP_PATH: MAX_CLIP_BYTES, PRINTED_CLAIM_PATH: 2 * MAX_FRAME}.get(
            request.url.path, MAX_AUDIO + 2 * MAX_FRAME
        )
        if int(length) > media_limit + 64 * 1024:  # Allow the multipart envelope.
            return JSONResponse({"detail": "Upload exceeds this route's size limit."}, status_code=413)
    return await call_next(request)


def health(request: Request):
    recognizer = request.app.state.checker.recognizer
    return {"status": "ready", "model": recognizer.model_name, "ocr": recognizer.ocr_name, "printedClaims": True, "liveSources": True}


async def analyze(request: Request, audio: UploadFile, frame: UploadFile, startFrame: UploadFile,
                  mixedScene: bool = Form(False), liveSources: bool = Form(False)):
    finding = await request.app.state.checker.check_window(
        audio=await audio.read(MAX_AUDIO + 1),
        start_frame=await startFrame.read(MAX_FRAME + 1),
        end_frame=await frame.read(MAX_FRAME + 1),
        wait=False,
        mixed_scene=mixedScene, live_sources=liveSources,
    )
    # The upload report can show a separate review of a spoken claim when the
    # item is unidentified. The live sign has room for one finding.
    if finding["state"] == "unknown" and "claimReview" in finding:
        finding = {**finding, **finding["claimReview"], "state": "warning", "scope": "spoken-claim"}
    if finding.get("scope") == "spoken-claim":
        return {**finding, "titleTh": "คำเตือนเกี่ยวกับคำกล่าวเรื่อง Planty Life ที่เพิ่งได้ยิน",
                "titleEn": "Planty Life warning about the spoken claim just heard"}
    return finding


async def analyze_printed_claim(request: Request, frame: UploadFile, startFrame: UploadFile):
    finding = await request.app.state.checker.check_printed_claim(
        start_frame=await startFrame.read(MAX_FRAME + 1),
        end_frame=await frame.read(MAX_FRAME + 1),
    )
    return {"finding": finding}


def create_app(upload_directory=UPLOAD_DIR):
    app = FastAPI(lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)
    app.add_middleware(CORSMiddleware, allow_origin_regex=EXTENSION_ORIGIN, allow_methods=["GET", "POST"])
    app.middleware("http")(validate_upload)
    app.add_middleware(TrustedHostMiddleware, allowed_hosts=["127.0.0.1", "localhost"])
    app.get("/health")(health)
    app.post("/analyze")(analyze)
    app.post(PRINTED_CLAIM_PATH)(analyze_printed_claim)
    mount_upload(app, upload_directory)
    return app


app = create_app()


if __name__ == "__main__":
    uvicorn.run(app, host="127.0.0.1", port=8765, access_log=False, proxy_headers=False)
