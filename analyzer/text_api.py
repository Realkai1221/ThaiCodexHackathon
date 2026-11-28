"""JSON route for already-transcribed or written promotional claims."""

import json
import re

from starlette.applications import Starlette
from starlette.concurrency import run_in_threadpool
from starlette.middleware import Middleware
from starlette.middleware.cors import CORSMiddleware
from starlette.middleware.trustedhost import TrustedHostMiddleware
from starlette.requests import ClientDisconnect, Request
from starlette.responses import JSONResponse

from .text_analysis import ExtractionUnavailable, analyze_text


EXTENSION_ORIGIN = r"chrome-extension://[a-p]{32}"
BODY_LIMIT = 64 * 1024
FIELD_LIMITS = {"transcript": 4000, "text": 4000, "label_text": 500}


def error(code, detail):
    return JSONResponse({"status": "error", "detail": detail}, status_code=code)


async def analyze_text_request(request: Request):
    origin = request.headers.get("origin")
    if origin is not None and not re.fullmatch(EXTENSION_ORIGIN, origin):
        return error(403, "This service accepts local extension requests only.")
    media_type = request.headers.get("content-type", "").split(";", 1)[0].strip().lower()
    if media_type != "application/json":
        return error(415, "Send application/json.")
    body = bytearray()
    try:
        async for chunk in request.stream():
            if len(body) + len(chunk) > BODY_LIMIT:
                return error(413, "Request body exceeds 64 KiB.")
            body.extend(chunk)
        payload = json.loads(body.decode("utf-8"))
    except (ValueError, RecursionError, ClientDisconnect):
        return error(400, "Send a valid UTF-8 JSON object.")

    if not isinstance(payload, dict) or payload.keys() - FIELD_LIMITS.keys():
        return error(422, "Use transcript, text and optional label_text fields.")
    inputs = {field: payload.get(field, "") for field in FIELD_LIMITS}
    for field, value in inputs.items():
        if not isinstance(value, str):
            return error(422, f"{field} must be a string.")
        if len(value) > FIELD_LIMITS[field]:
            return error(422, f"{field} exceeds {FIELD_LIMITS[field]} characters.")
        try:
            value.encode("utf-8")
        except UnicodeEncodeError:
            return error(422, f"{field} contains invalid Unicode.")
    if not (inputs["transcript"].strip() or inputs["text"].strip()):
        return error(422, "Provide a non-empty transcript or text.")

    try:
        result = await run_in_threadpool(analyze_text, inputs)
    except ExtractionUnavailable as exc:
        return error(503, str(exc))
    return JSONResponse(result, headers={"Cache-Control": "no-store"})


def add_text_route(app):
    app.add_route("/analyze/text", analyze_text_request, methods=["POST"])


# Also run independently when only transcript and text inputs are needed.
app = Starlette(middleware=[
    Middleware(TrustedHostMiddleware, allowed_hosts=["127.0.0.1", "localhost"]),
    Middleware(CORSMiddleware, allow_origin_regex=EXTENSION_ORIGIN,
               allow_methods=["POST"], allow_headers=["Content-Type"]),
])
add_text_route(app)


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="127.0.0.1", port=8766, access_log=False, proxy_headers=False)
