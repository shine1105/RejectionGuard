# Phase 10 evaluation

Run date 2026-12-08. Applicant scenarios use synthetic data. Timings are local measurements from one run.

## Official notice corpus

The [source registry](../datasets/notifications/sources.json) records ten hash-verified PDFs from five authorities, with five notices each for development and held-out evaluation. The text-layer parser opened all ten and processed 542 pages. Of those, 521 yielded at least 30 characters. The remaining 21 include sparse or image-only pages. The two-page NTA JEE Main notice had no qualifying text pages. OCR was outside this corpus check. Per-notice extraction took 1–3,558 ms, with a median of 187 ms.

Official rule precision, recall, field accuracy, citation accuracy, and incorrect-pass rates are pending independent owner review of the [ground truth](../docs/DATASETS.md). A local Ollama model was unavailable during this run.

## Synthetic extraction and validation

Run `bun run benchmark:smoke` for deterministic candidate replay. One incorrect qualification and one unsupported rule exercise scoring errors. A fourth candidate cites the wrong page and is rejected before scoring.

| Rule type     | True positives | False positives | False negatives | Fields correct |
| ------------- | -------------: | --------------: | --------------: | -------------: |
| Age           |              1 |               0 |               0 |            3/3 |
| Qualification |              0 |               1 |               1 |            0/2 |
| Date          |              1 |               0 |               0 |            3/3 |
| Unsupported   |              0 |               0 |               1 |            0/2 |
| Total         |              2 |               1 |               2 |           6/10 |

Synthetic rule precision was 66.7%, recall 50%, and field accuracy 60%. The compiler verified citations for all three emitted rules. Expected PASS, FAIL, and REVIEW all matched across three scenarios, with zero incorrect passes. These results describe the fixture replay.

Synthetic PDF text extraction took 72.30 ms. Over 1,000 validation iterations, median latency was 0.014 ms and P95 was 0.039 ms.

## Production browser timings

All four Playwright tests passed against the production bundle served by the Bun HTTP entry point in headless Chrome. The synthetic sample report appeared after 50.4 ms. The synthetic English PDF OCR flow reached its confirmation screen after 919.8 ms.

## Approved Ollama development baseline

The local Vercel AI SDK integration used `qwen3:4b-instruct` with model digest `0edcdef34593eac1aa2be9c7d06c432dcf81945adca5eca2f27662c18f168ba0`. Poppler 26.12.0 and Tesseract 5.5.5 ran English, Hindi and Tamil OCR on both pages of the scanned NTA JEE Main 2025 development notice. Initial compiler v3 runs emitted zero candidates on that scan and on a first-three-page IBPS PO XVI text-layer probe. These are development observations.

The compiler v4 prompt includes synthetic examples and temperature zero. On the scanned notice it read 6,230 characters, used 6.25 s for text extraction and OCR and 81.65 s for inference and compilation. Nine candidates yielded six pending rules with quotations matching the extracted pages, three rejected candidates and zero emitted unsupported rules. Runner peak RSS was about 110 MB. Ollama reported approximately 3.18 GB of resident model allocation at completion. The runner's CPU and RSS exclude the separate OCR and Ollama processes. These timings are single-run samples.

Manual inspection of those predictions found inferred precise dates for vague or relative schedule wording. In a synthetic unsupported-rule probe the compiler received two candidates, emitted one date rule, and rejected the other candidate. The revised prompt therefore still needs independent scoring and broader testing before production model selection.

The [measurement JSON](OLLAMA_DEVELOPMENT_METRICS.json) and [independent reviewer checklist](../docs/BENCHMARK_REVIEW.md) are available. Quotation matching checks source text presence. Independent semantic verification, official accuracy, and held-out unsupported-rule recall remain pending.
