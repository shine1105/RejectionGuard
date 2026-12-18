# Public examination watcher

The watcher polls the IBPS CRP updates board and the UPSC examination notifications page. Each adapter accepts only direct HTTPS PDFs on its authority’s allowlist. Requests use a RejectionGuard user agent, time and size limits, and one retry for transient transport failures. The poller declines redirects and records source health and extraction errors. [IBPS CRP updates](https://www.ibps.in/index.php/crp-updates/) · [UPSC examination notifications](https://www.upsc.gov.in/exam-notification/)

## Run locally

```sh
bun run watch:poll
bun run watch:serve
bun run watch:admin health
bun run watch:admin list
bun run watch:admin calendar
```

Use `bun run watch:poll 1` for a smoke run with one PDF per authority. A regular poll checks up to 12 relevant PDFs per source, prioritizing URLs it has yet to inspect. The service starts with sources that are due and repeats on a six-hour interval. Set `WATCHER_INTERVAL_HOURS` to change that interval. SQLite stores PDFs, extracted page text, source health, and version history at `.rejectionguard/watcher.sqlite`. Set `WATCHER_DB_PATH` to use a different file. Concurrent processes using the same file share per-authority leases.

The repository includes a six-hour GitHub Actions workflow that restores and saves its own watcher state with the Actions cache. The local SQLite database and Actions cache hold separate copies. GitHub may evict cached state and delay or skip scheduled runs.

## Import and publish

Use the administrative CLI for public notices. Create a JSON record using an official direct PDF link, its document classification and, when known, publication date and exact examination key:

```json
{
  "authority": "IBPS",
  "title": "Example notice",
  "sourceUrl": "https://www.ibps.in/wp-content/uploads/example.pdf",
  "classification": "notice",
  "publicationDate": "2026-07-01",
  "examKey": "ibps-po-mt-xvi"
}
```

```sh
bun run watch:admin import notice.json ./public-notice.pdf
bun run watch:admin show DOCUMENT_ID
bun run watch:admin link CORRIGENDUM_ID BASE_NOTICE_ID
bun run watch:admin publish reviewed-snapshot.json
```

Omit the PDF path to download the recorded official URL. Automatic polling extracts embedded text. Manual import can use Poppler and Tesseract on scanned public notices. The watcher saves the PDF even when page extraction fails so a repeated import can recover the extracted evidence.

The watcher reuses identical PDF bytes by SHA-256 and records same-URL replacements. An unambiguous examination key can associate a corrigendum with its original notice. Use `link` to resolve an ambiguous or missing association.

Provide `documentId`, `baseVersion`, `posts`, and the complete effective `rules` array in a reviewed snapshot. Use `baseVersion: 0` for the first publication. Include `publicationDate` when the source listing omitted it. Use the watcher document ID as the compiler’s `--source-id` and as `evidence.sourceDocumentId`. Verify each rule’s interpretation before marking it `approved`. Publication checks each quotation against the stored page, preserves approved earlier evidence when still applicable, and records added, removed, and modified rules. An amendment requires explicit publication and a matching current base version. [Compiler guide](./COMPILER.md)

## Read the results

The API serves published snapshots at `/api/v1/exams` and `/api/v1/exams/:id`, with `/posts`, `/rules`, and `/changes` suffixes. The ID is the base watcher document ID returned in `examId`. The authorities endpoint is `/api/v1/authorities`. Resolve retained evidence IDs to the original PDF at `/api/v1/documents/:id`. `/api/v1/calendar` returns pending date candidates with a PDF URL, page and quotation. The calendar covers explicitly labeled date patterns, gives date-level evidence, and retains separate events from different notices and amendments. Review the published snapshot and official notice before applying those dates to a decision.

In the web catalog, choose **Load published examinations** to request reviewed snapshots from the running API. Opening a notice resolves each evidence document independently. The wizard pins the selected version and post through report generation and rechecks. Reopen the catalog and load again to see newer publications. The report retains a coverage review because the publication contract does not attest to completeness. The archived SSC snapshot remains available offline.

## Durable compilation and local review

Run `bun run watch:compile once` for one eligible job, or `bun run watch:compile serve` for a continuous worker. Start the watcher separately so it can discover new public notice PDFs. The worker uses local Ollama and the configured `LLM_MODEL` and `OLLAMA_BASE_URL`. It uses the same `WATCHER_DB_PATH` as the watcher. It processes notices and corrigenda with usable stored page text. Scanned or failed extractions require a successful OCR-assisted import before they become eligible.

The stored documents act as durable input. Each worker cycle transactionally reconciles eligible documents into jobs, keyed by document identity and a fingerprint of the compiler version, provider, model and endpoint. Restarting backfills any eligible document committed before the worker ran. A concurrency-safe lease fences writes from expired workers. Each job gets three automatic attempts, with 30- and 60-second delays after a reported failure. An expired lease can be reclaimed, and expiry on the last attempt marks the job failed. A manual retry starts a new attempt budget. The worker has a 15-minute ceiling per attempt. Model output is persisted as pending rules, compiler conflicts and rejected candidates.

Open the operator interface with `bun run watch:review`. It binds to `127.0.0.1:4174` by default. Set `REVIEW_PORT` to use a different local port. Use the username `reviewer` and the session password displayed in the terminal. This is a single-operator local interface with a session credential. The reviewer name is recorded as entered. Keep it on loopback.

1. Open a ready job and inspect each candidate, its quotation, its extracted page and the official PDF. Resolve compiler conflicts and rejected candidates as needed.
2. Edit the effective snapshot JSON. Supply post mappings and carry forward earlier rules that still apply. Remove superseded rules, verify meaning and page references, and mark only reviewed rules as approved. Validate and preview the changes.
3. Confirm semantic review and record approval. The server binds approval to the exact previewed snapshot and records the reviewer, time and snapshot.
4. Use the separate publication action. Publication rechecks the current base version, source association, post mapping, approval and page quotations. A stale approval must be reviewed again against the latest snapshot. Repeated publication of the same approval returns the existing published version.

The operator UI runs separately from the public API. The worker produces drafts only. A hosted model, shared multi-user review and any production exposure require separate approval.

### Compile one draft with Gemini

`bun run watch:compile:gemini` uses `GEMINI_API_KEY` for one eligible public notice from the selected watcher database. It defaults to `gemini-3.5-flash-lite`; set `GEMINI_MODEL` to choose another Gemini model. This command sends stored public notice text to Gemini and can use billable quota. It produces a pending draft in the same review queue. Keep the API key in an ignored environment file and use `bun --env-file=/path/to/.env run watch:compile:gemini` if the key is stored outside the checkout. The continuous worker remains local.
