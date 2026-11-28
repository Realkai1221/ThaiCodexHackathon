"""Local Chrome extension analyzer. Start from the repository root with python -m analyzer.server."""

import asyncio
import logging
import re
from contextlib import asynccontextmanager

import uvicorn
from fastapi import FastAPI, HTTPException, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from starlette.concurrency import run_in_threadpool
from starlette.middleware.trustedhost import TrustedHostMiddleware

from .evidence import assess
from .recognition import InvalidCapture, LocalRecognizer
from .text_api import add_text_route


@asynccontextmanager
async def lifespan(app):
    # Startup completes only after both OCR and speech recognition are usable.
    app.state.recognizer = await run_in_threadpool(LocalRecognizer)
    app.state.busy = asyncio.Lock()
    try:
        yield
    finally:
        app.state.recognizer.work.cleanup()


app = FastAPI(lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)
EXTENSION_ORIGIN = r"chrome-extension://[a-p]{32}"
MAX_AUDIO = 6 * 1024 * 1024
MAX_FRAME = 2 * 1024 * 1024
app.add_middleware(CORSMiddleware, allow_origin_regex=EXTENSION_ORIGIN, allow_methods=["GET", "POST"])
app.add_middleware(TrustedHostMiddleware, allowed_hosts=["127.0.0.1", "localhost"])


@app.middleware("http")
async def validate_upload(request: Request, call_next):
    origin = request.headers.get("origin")
    if origin is not None and not re.fullmatch(EXTENSION_ORIGIN, origin):
        return JSONResponse({"detail": "This service accepts local extension requests only."}, status_code=403)
    if request.method == "POST":
        length = request.headers.get("content-length", "")
        if not length.isdecimal():
            return JSONResponse({"detail": "Send a fixed-length captured segment."}, status_code=411)
        if int(length) > MAX_AUDIO + 2 * MAX_FRAME + 64 * 1024:
            return JSONResponse({"detail": "Captured segment is too large."}, status_code=413)
    return await call_next(request)


add_text_route(app)


@app.get("/health")
def health(request: Request):
    recognizer = request.app.state.recognizer
    return {"status": "ready", "model": recognizer.model_name, "ocr": recognizer.ocr_name}


@app.post("/analyze")
async def analyze(request: Request, audio: UploadFile, frame: UploadFile, startFrame: UploadFile):
    if request.app.state.busy.locked():
        raise HTTPException(429, "The previous segment is still being checked.")
    async with request.app.state.busy:
        audio_bytes = await audio.read(MAX_AUDIO + 1)
        jpeg = await frame.read(MAX_FRAME + 1)
        start_jpeg = await startFrame.read(MAX_FRAME + 1)
        if len(audio_bytes) > MAX_AUDIO or max(len(jpeg), len(start_jpeg)) > MAX_FRAME:
            raise HTTPException(413, "Audio or image exceeds the per-segment size limit.")
        try:
            transcript, label, start_label = await run_in_threadpool(
                request.app.state.recognizer.recognize, audio_bytes, jpeg, start_jpeg,
            )
        except InvalidCapture as exc:
            raise HTTPException(422, str(exc)) from exc
        except Exception as exc:
            # Keep raw capture, filenames, text and stack traces out of request logs.
            logging.error("Recognition unavailable (%s)", type(exc).__name__)
            raise HTTPException(503, "Local recognition failed. Check the analyzer terminal and retry.") from exc
        return assess(transcript, label, start_label)


if __name__ == "__main__":
    uvicorn.run(app, host="127.0.0.1", port=8765, access_log=False, proxy_headers=False)
