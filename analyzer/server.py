"""Local Chrome extension analyzer. Start from the repository root with python -m analyzer.server."""

import re
from contextlib import asynccontextmanager

import uvicorn
from fastapi import FastAPI, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from starlette.concurrency import run_in_threadpool
from starlette.middleware.trustedhost import TrustedHostMiddleware

from .checker import MAX_AUDIO, MAX_FRAME, WindowChecker
from .recognition import LocalRecognizer


@asynccontextmanager
async def lifespan(app):
    # Startup completes only after both OCR and speech recognition are usable.
    app.state.checker = WindowChecker(await run_in_threadpool(LocalRecognizer))
    try:
        yield
    finally:
        await app.state.checker.close()


app = FastAPI(lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)
EXTENSION_ORIGIN = r"chrome-extension://[a-p]{32}"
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


@app.get("/health")
def health(request: Request):
    recognizer = request.app.state.checker.recognizer
    return {"status": "ready", "model": recognizer.model_name, "ocr": recognizer.ocr_name}


@app.post("/analyze")
async def analyze(request: Request, audio: UploadFile, frame: UploadFile, startFrame: UploadFile):
    return await request.app.state.checker.check_window(
        audio=await audio.read(MAX_AUDIO + 1),
        start_frame=await startFrame.read(MAX_FRAME + 1),
        end_frame=await frame.read(MAX_FRAME + 1),
        wait=False,
    )


if __name__ == "__main__":
    uvicorn.run(app, host="127.0.0.1", port=8765, access_log=False, proxy_headers=False)
