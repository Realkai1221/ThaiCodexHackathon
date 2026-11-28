# Transcript and text analyzer

Send a transcript, written promotional copy, or both to `POST /analyze/text`. The endpoint returns Thai and English explanations and uses reviewed official sources stored in `regulatory_sources.json`.

## Run

With the [analyzer environment](https://github.com/Realkai1221/ThaiCodexHackathon/blob/main/analyzer/README.md) active, run `python -m analyzer.server` after applying the backend patch. The text endpoint shares port `8765` with the extension's existing multipart endpoint.

For text-only use without the speech and OCR models, run `python -m analyzer.text_api`. This starts the endpoint on `127.0.0.1:8766` and needs only Starlette and Uvicorn.

```sh
curl -sS http://127.0.0.1:8766/analyze/text \
  -H 'Content-Type: application/json' \
  --data '{"transcript":"ครีมตัวนี้รักษาโรคข้อได้","text":"Planty Life"}' | python3 -m json.tool --no-ensure-ascii
```

- `transcript` is the spoken content, up to 4,000 characters.
- `text` is additional written content such as a caption or advertisement, up to 4,000 characters.
- Optional `label_text` gives the explicitly associated brand or product name, up to 500 characters. A standalone `Product: <name>` line in `text` is also accepted. The demo accepts the standalone Planty Life label in `text`.

## Response

`status` is `warning` for a matching product-specific alert, `unverified` for a named product without a matching alert, `unclear` when a health claim is detected but its product identity is missing, or `no_claim` when no promotional health claim was detected. Invalid requests return a JSON error with a non-2xx HTTP status.

Use `verdict` for the claim outcome and `verdict_th` or `verdict_en` for display. The text endpoint returns:

| Verdict | Meaning |
| --- | --- |
| `official_warning` | A reviewed official alert covers the product and claim. |
| `regulatory_concern` | The claim raises a concern under applicable guidance, with no matching product-specific warning in the catalog. |
| `insufficient_evidence` | The reviewed catalog lacks enough evidence to verify the claim. |
| `no_health_claim` | The input contains no detected promotional health claim. |

The top-level result is the highest-priority finding, with official warnings first and regulatory concerns next. The `claims` array includes up to 12 results with input quotes and the field each came from. The top-level `transcript` echoes the supplied transcript. The product-specific source fields appear with the dated Planty Life finding. Each applicable entry in `regulatory_comparisons` gives the jurisdiction, authority, source link and date when available, and bilingual regulatory context.

The reviewed guidance covers treatment and prevention claims for cosmetics and dietary supplements in Thailand, the United States, and the United Kingdom. The existing media endpoint continues to handle the SARA ingredient-and-strength demonstration. General regulatory comparisons describe the marketing claim in the supplied text. Their applicability depends on the stated or inferred product category.

## Claim extraction and evidence matching

Set `OPENAI_API_KEY` in the analyzer process environment before starting the text endpoint. By default it sends the request's text fields to OpenAI and uses `gpt-4.1-mini` to extract verbatim claims and classify their topics and product types. The response includes `analysis_mode: "openai"`. Set `TEXT_ANALYSIS_MODEL` to override the model with one that supports Chat Completions structured outputs.

The Python backend checks each extracted quote against the input. It uses the claim and product to select records and guidance from the reviewed source catalog. The model has no evidence lookup tools and supplies no citations.

The service returns HTTP 503 if extraction is unavailable. For an offline demo, start the service with `TEXT_ANALYSIS_MODE=local_rules python -m analyzer.text_api`. That mode uses phrase patterns for common Thai and English demo claims and reports `analysis_mode: "local_rules"`.

Run the backend regression tests with `python -m unittest analyzer.test_text_analysis -v`.
