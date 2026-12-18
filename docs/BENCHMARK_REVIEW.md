# Independent official benchmark review

**Status: pending independent review.** The files in this packet provide source metadata and page indexes. They do not attest to a complete interpretation of an examination notice or establish benchmark accuracy.

- [Development checklist index](../datasets/review-packets/development/index.json)
- [Held-out checklist index](../datasets/review-packets/held-out/index.json)
- [Ground-truth format and scoring](DATASETS.md)

Each source packet records the official PDF URL and SHA-256, PDF page links, text-layer section hints and pages requiring scan inspection. The archived SSC development packet includes existing candidate fields as an unreviewed reference. Other candidates are included only when there is an actual prediction file for that source. Empty candidate lists mean extraction candidates are unavailable. They do not mean that the PDF has no relevant requirements.

## Review workflow

1. Open the official PDF from the packet. Confirm the PDF hash and identify the original notice and any governing corrigenda. Record scope and any exclusion before labeling.
2. Review the notice independently before opening model candidates. For each rule, record the exact post or global scope, actual PDF page, exact quotation, rule type and normalized expected values. Record ambiguity or an unsupported rule explicitly. Check tables, footnotes, annexures and scan-marked pages visually.
3. Compare the frozen independent rules with candidates only after recording the initial interpretation. Check exact boundaries, timezones, units, conditions, exceptions and source page. In a candidate row, enter the expected rule and choose accept, correct, or reject. Add omitted rules separately. A text-layer match confirms a quotation match only.
4. Have the independent reviewer verify both interpretation and evidence. Only then create the corresponding JSON file under `datasets/ground-truth`, with their actual reviewer name and date, and explicitly confirm that the labels are frozen.
5. Keep held-out labels separate from development prompts and tuning. Score the approved predictions only after the independent labels are frozen, including unsupported-rule precision and recall, citation accuracy and per-type counts.

## Regenerate packets and run the development baseline

Use manifest-named public PDFs from a local directory. The commands fail on a mismatched hash. The first two commands use only the machine-readable text layer to build page indexes and do not call a model.

```sh
bun run benchmark:official review development /path/to/pdfs ./datasets/review-packets/development
bun run benchmark:official review held-out /path/to/pdfs ./datasets/review-packets/held-out
bun run benchmark:official extract development /path/to/pdfs .rejectionguard/development-benchmark
bun run benchmark:official review development /path/to/pdfs .rejectionguard/review-with-candidates - .rejectionguard/development-benchmark/predictions.json
```

The extraction command uses Ollama through the Vercel AI SDK, verifies the installed `qwen3:4b-instruct` model digest, retains page evidence, and requires Poppler and Tesseract with English, Hindi and Tamil packs. It records per-document processing and inference latency, verified quotations, rejected candidates, unsupported predictions, runner CPU and peak RSS, and Ollama's end-of-run residency where available. Runner utilization excludes OCR children and the Ollama process. Use the scorer against approved labels for accuracy. The baseline runner limits model inference to development notices. Use the existing compiler and scorer for held-out evaluation after the independent review gate, without tuning on that split.

No applicant documents or OCR outputs belong in this corpus. No paid provider is used by these commands.

## Check review progress locally

Run `bun run benchmark:status` from the project root. It lists every registered notice in both splits and exits with code 1 if either split is empty or any check fails. For missing labels, follow the independent review workflow above. For mismatches, compare the source ID, PDF hash, packet metadata and page numbers before scoring.

The check reads local JSON only. It checks recorded review assertions and page bounds. It cannot authenticate the reviewer, rehash the PDF, verify quotation text or establish that the labels are complete. A passing result alone does not authorize scoring or publication.
