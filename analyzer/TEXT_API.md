# Transcript and text analyzer

Send a transcript, written promotional copy, or both to `POST /analyze/text`. The endpoint returns Thai and English explanations and uses reviewed official sources stored in `regulatory_sources.json`.

## Run

With the [analyzer environment](https://github.com/Realkai1221/ThaiCodexHackathon/blob/main/analyzer/README.md) active, run `python -m analyzer.server` after applying the backend patch. The text endpoint shares port `8765` with the extension's existing multipart endpoint.

For text-only use without the speech and OCR models, run `python -m analyzer.text_api`. This starts the endpoint on `127.0.0.1:8766` and needs only Starlette and Uvicorn.

```sh
curl -sS http://127.0.0.1:8766/analyze/text \
  -H 'Content-Type: application/json' \
  --data '{"transcript":"ครีมตัวนี้รักษาโรคข้อได้","text":"Planty Life"}'
```

- `transcript` is the spoken content, up to 4,000 characters.
- `text` is additional written content such as a caption or advertisement, up to 4,000 characters.
- Optional `label_text` gives the explicitly associated brand or product name, up to 500 characters. A standalone `Product: <name>` line in `text` is also accepted. The demo accepts the standalone Planty Life label in `text`.

## Response

`status` is `warning` for a matching product-specific alert, `unverified` for a named product without a matching alert, `unclear` when a health claim is detected but its product identity is missing, or `no_claim` when no promotional health claim was detected. Invalid requests return a JSON error with a non-2xx HTTP status.

The top-level result is the highest-priority finding, with `warning` first. The `claims` array includes up to 12 results with input quotes and the field each came from. The top-level `transcript` echoes the supplied transcript. The product-specific source fields appear with the dated Planty Life finding. Each applicable entry in `regulatory_comparisons` gives the jurisdiction, authority, source link and date when available, and bilingual regulatory context.

The reviewed guidance covers treatment and prevention claims for cosmetics and dietary supplements in Thailand, the United States, and the United Kingdom. The existing media endpoint continues to handle the SARA ingredient-and-strength demonstration. General regulatory comparisons describe the marketing claim in the supplied text. Their applicability depends on the stated or inferred product category.

## Optional AI extraction

The default `local_rules` mode covers common Thai and English phrases. For paraphrases and more languages, set `TEXT_ANALYSIS_MODEL=gpt-4.1-mini` and `OPENAI_API_KEY` in the analyzer process environment. This sends the submitted fields for text requests to OpenAI and returns `analysis_mode: "openai"`. The service checks extracted quotes against the input and selects sources from its local catalog. If the provider is unavailable, `local_fallback` indicates that the service applied the local rules. Keep credentials in the server environment.

Run the backend regression tests with `python -m unittest analyzer.test_text_analysis -v`.
