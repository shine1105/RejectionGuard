# Public notification compiler

Run from the repository root. Use this CLI only with public examination notices.

```sh
bun run compile --url 'https://ssc.gov.in/api/attachment/uploads/masterData/NoticeBoards/CGLE_Reopen_23062026.pdf' --inspect
bun run compile --file ./public-notice.pdf --public-notice --source-id my-source-id --out predictions.json
```

`--inspect` outputs page-numbered text and section hints without model calls. For pages with fewer than 30 text characters, the compiler attempts local OCR with Poppler (`pdftoppm`) and Tesseract. Set `OCR_LANGUAGES=eng+hin+tam` if those language packs are installed. PDFs are capped at 25 MiB and 200 pages. URL import accepts direct HTTPS PDFs from the listed official hosts and refuses redirects. It is an operator CLI. Public ingestion endpoints and their network hardening belong to a later phase.

## Providers

The default is local Ollama with `qwen3:4b-instruct`. Install Ollama, then start a local-only server and pull the model from another terminal:

```sh
OLLAMA_NO_CLOUD=1 OLLAMA_CONTEXT_LENGTH=16384 ollama serve
```

```sh
ollama pull qwen3:4b-instruct
```

The model download is approximately 2.5 GB. Performance and extraction quality depend on the machine and model. Page inspection and candidate replay work without Ollama. [Ollama local configuration](https://docs.ollama.com/faq) · [Qwen3 model and license](https://ollama.com/library/qwen3%3A4b-instruct)

Hosted adapters require explicit provider, model, and credential settings in the root `.env`. Availability, quotas, and charges depend on the account and model.

| Provider     | Configuration                                                    |
| ------------ | ---------------------------------------------------------------- |
| `gemini`     | `GEMINI_API_KEY`                                                 |
| `groq`       | `GROQ_API_KEY`                                                   |
| `openrouter` | `OPENROUTER_API_KEY`                                             |
| `ollama`     | Local OpenAI-compatible URL, default `http://127.0.0.1:11434/v1` |

Model calls use the AI SDK's structured-object output with overlapping page batches and bounded retries. PDF text is supplied as data. A strict compiler-side parse validates every result against the shared rule schema. The compiler sets evidence verification and review metadata itself. Every emitted rule is pending semantic review, with confidence initialized to zero until a review process defines it. Evidence verification checks the submitted quotation against the cited page. Extraction from OCR and content with challenging table layouts still requires manual review. Conflict detection flags differing age, image, and date values in comparable scopes, leaving room for conditional and amendment interpretation during review.

## Reproducible replay and benchmarking

Use `--candidates ./candidates.json` to replay stored candidates without a provider. The input format is:

```json
{
  "candidates": [
    {
      "type": "date",
      "page": 1,
      "postCode": null,
      "quote": "Synthetic example: apply by 31 January 2027.",
      "fieldsJson": "{\"event\":\"applicationDeadline\",\"date\":\"2027-01-31\",\"tentative\":false}"
    }
  ]
}
```

`--source-id` should equal the manifest ID for the PDF. Confirm the reported SHA-256 hash against the manifest. `--out` writes one document in the [benchmark predictions format](./DATASETS.md). Combine document entries from the same split to benchmark multiple notices.

Runs and cached outputs are stored under `.rejectionguard/` by default, or under `--state-dir`. Each attempt gets its own record. A retry reuses successful cached results for the same PDF, source ID, provider/model, compiler version, and OCR settings. Replay input also participates in the cache key. Failed attempts can be rerun. Run and cache persistence is local JSON in this phase. The watcher can publish reviewed rule snapshots with page evidence in its SQLite store. See the [watcher guide](./WATCHER.md).

## Approved initial configuration

Use the Vercel AI SDK with local Ollama and `qwen3:4b-instruct` as the initial candidate. The Gemini, Groq and OpenRouter integrations remain configurable. The automated worker and official development baseline use only local Ollama. Keep provider credentials local and obtain approval before paid usage.

Machine-readable public PDFs use the embedded text layer. Sparse pages can use Poppler and Tesseract with `OCR_LANGUAGES=eng+hin+tam` when all three packs are installed. The watcher keeps automatic OCR optional via `WATCHER_OCR_ENABLED=true` for a host with those tools. The default container has no system OCR tools. For scans already ingested without usable text, reimport with the local operator CLI. Browser-local Tesseract.js and MediaPipe continue to handle applicant workflows.

See the [review packets and measurement procedure](BENCHMARK_REVIEW.md) for latency, runner resources and the independent accuracy gate.
