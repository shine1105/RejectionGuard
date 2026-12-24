# RejectionGuard technical walkthrough

## What to have ready for a real applicant check

Keep the records on your device and enter or upload them directly in the running application.

| Screen             | Data you need                                                                                          | Where to get it                                                                                                                                           |
| ------------------ | ------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Examination        | Authority, notice year and exact post                                                                  | The relevant official notice and any corrigenda                                                                                                           |
| Applicant profile  | Name and date of birth exactly as entered on your application                                          | Your application draft                                                                                                                                    |
| Applicant profile  | Reservation category and any applicable relaxation                                                     | The category you intend to claim and the official conditions                                                                                              |
| Applicant profile  | Qualification level and completion date                                                                | The degree, result or official completion record                                                                                                          |
| Documents          | Name and DOB on your Class 10 or matriculation certificate                                             | Type both fields manually, or select a local PDF, JPEG, PNG or WebP for OCR and confirm the result                                                        |
| Application images | The signature file you intend to submit                                                                | For the bundled notice, use JPEG/JPG in the stated 10–20 KB range                                                                                         |
| Manual review      | Proof of any claimed relaxation or equivalence, category certificates, and the live photo instructions | The governing notice and your original records. Keep these available for manual review because the current wizard does not collect all supporting fields. |

No environment variables, provider credentials, database, or actual applicant data are needed to start the browser application. The bundled catalog includes the archived SSC CGL 2024 Auditor and Accountant C&AG posts. The wizard uses the current browser clock, so the archived deadline fails even when other checks pass. To check a published notice, start the API and open the catalog, which loads notices automatically. The wizard pins the selected published version and uses its approved rules for the selected post. Publication verifies individual rules but does not attest to full coverage, so this workflow retains a coverage review. The published form derives fields from the approved rules for the selected post. The archived form retains its fixed workflow.

## 1. Runtime and repository layout

Bun 1.2.18 manages the workspace, runs tests, and runs the HTTP API and operator CLIs. Node.js 24 launches Vite and Playwright. Install with `bun install --frozen-lockfile` and run `bun run dev` from the repository root. Vite serves the React app on localhost, normally port 5173. The development proxy forwards `/api` to localhost port 3000 by default. The combined command starts the API and the web server.

- `apps/web` contains React entry points, the core catalog, the preflight wizard, the browser workers and tools, and the alert UI.
- `apps/api` contains Hono routes, the production static handler, and alert account and delivery services.
- `packages/rule-schema`, `validation-engine`, and `name-match` define executable rules, evaluation, and identity comparison.
- `packages/doc-reader` and `image-checker` supply browser-compatible extraction and measurement logic.
- `packages/rule-compiler`, `watcher`, `alerts`, and `extraction-benchmark` handle notice processing, storage, alert contracts, and extraction evaluation.
- `datasets`, `scripts`, `.github/workflows`, `deploy`, and `evidence` contain fixtures, operator tooling, verification, packaging, and observed results.

## 2. Browser entry point and state

`apps/web/src/main.tsx` mounts React. `App.tsx` manages catalog search, authority and status filtering, selected examination and post, preflight, and navigation to the alert panel. `preflight/catalog.ts` defines the archived examination and its evidence-backed rule data. The detail screen renders those rules and links to PDF page anchors. **Start preflight** opens blank state for the profile, confirmed matriculation details, and signature measurements.

`Preflight.tsx` holds the wizard state in React memory. Edits invalidate profile confirmation. The document step offers manual values and OCR suggestions. It passes confirmed document records with the source label `matriculation`. The image step sends measurements to the engine. The UI constructs an `Applicant` and calls `validateApplication()` with the chosen post, current ISO instant, and coverage flag. The report groups the returned check statuses, links to official evidence, supports editing and rerunning, and uses browser print styles for PDF export. The report omits raw identity fields.

### Form generation for published rules

`preflight/form-plan.ts` selects approved rules applicable to the pinned post and derives input groups for age, identity sources, qualifications, categories, relaxation conditions, certificates and image kinds. `PublishedForm.tsx` renders these inputs and passes only confirmed records plus local image measurements to the existing engine. Edits require renewed confirmation, and identity document fields also need confirmation against their named source. A partial certificate inventory leaves omitted records in REVIEW. Explicitly confirming the complete inventory allows a required missing certificate to fail. Unsupported requirements continue to appear in the report for manual review. The published form accepts identity fields by manual entry. Local OCR remains available through the existing document tools and archived workflow.

## 3. Local document and image processing

`apps/web/local-assets.ts` stages PDF.js, Tesseract workers, English/Hindi/Tamil language assets, and the MediaPipe face model. `local/runtime.ts` resolves these static assets against the application origin. For a document, it limits input to 20 MiB and PDFs to eight pages. It renders PDF pages with PDF.js, runs local OCR with Tesseract, masks recognized sensitive identifiers, and proposes fields using the label parser in `doc-reader`. Conflicting OCR readings require manual correction. The user checks the name and DOB against the original before confirming them. Raw OCR and file bytes are held locally for processing. The wizard does not persist them to browser storage or send them to the API.

`image-checker` identifies JPEG, PNG and WebP from file bytes, decodes dimensions and size, and can estimate background color. The separate tools panel uses MediaPipe face detection and can create a corrected copy using scaling, padding, and bounded compression attempts. A correction creates a separate download. Face position and background are estimates. The core wizard checks the signature and leaves the official live photo step for manual review.

## 4. Rules and deterministic evaluation

`rule-schema/src/index.ts` uses strict Zod schemas and exports TypeScript types and JSON Schema. Each rule carries an ID, optional post code, source document ID, PDF page and quote, an evidence verification flag, confidence, and semantic review status. Rules use type-specific fields such as minimum and maximum DOB or deadline timezone. Review approval and page verification are separate requirements for execution.

`validation-engine/src/index.ts` parses the rules, applicant and context, enforces unique rule IDs, restricts rules by post, detects conflicts, and dispatches checks. It receives evaluation time as input. Identical inputs give identical outcomes. There are no model or network calls in the engine.

| Logic                          | What it checks                                                                                                                                                                                                                          |
| ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `age.ts`                       | Uses published DOB boundaries where present and completed years otherwise. Category relaxations extend the upper limit and can require condition or certificate confirmation.                                                           |
| `credentials.ts`               | Checks qualification level, explicit alternatives, subjects, marks and completion by the cutoff. Certificate rules can consider issue date, expiry, financial year and format confirmation. The wizard exposes a smaller set of fields. |
| `deadline.ts`                  | Interprets dates in the rule timezone. The engine can return REVIEW near ambiguous deadlines or when dates conflict.                                                                                                                    |
| `identity.ts` and `name-match` | Compare required confirmed fields against the specified document. A confirmed DOB mismatch can fail. Initials, ordering, spelling and Hindi/Tamil transliteration variants require human confirmation.                                  |
| `image-checker`                | Applies verified measurements such as file format, size and dimensions and attaches rule evidence to outcomes.                                                                                                                          |
| Coverage                       | Missing coverage, an unresolved post, unverified evidence and unsupported rules produce review results as applicable. A definitive FAIL takes priority, then REVIEW, then PASS.                                                         |

See [validation semantics](VALIDATION.md), [rule formats](RULE_SCHEMA.md), [identity matching](IDENTITY.md), and [browser processing](BROWSER_PROCESSING.md).

## 5. Public notice ingestion, compilation and publication

The watcher adapters in `packages/watcher/src/sources.ts` read IBPS and UPSC listings. The poller bounds network requests, checks direct official HTTPS links, and uses per-authority leases for concurrent polling. The SQLite store retains public PDFs by SHA-256 hash, extracted page text, source health, pending date candidates, and version history. A same-URL replacement or corrigendum can be associated with its base examination. Automatic polling processes embedded PDF text. Manual import can recover scanned notices using local Poppler and Tesseract.

The compiler accepts public notices only. Inspection exposes page text and section hints. Candidate generation can call Ollama or a configured hosted provider. The compiler validates candidate shape and checks that a quotation appears on the nominated page. It records extraction attempts and can replay saved candidates deterministically. An operator verifies semantic interpretation before publishing. Publication checks the base version, verifies the evidence again, and stores the full effective snapshot and rule changes. Calendar candidates remain pending and are not authoritative deadlines.

Use `bun run watch:poll` for one discovery run, `bun run watch:serve` for recurring polling, and `bun run watch:admin` for review and publication. Use `bun run watch:compile serve` to enqueue stored public notices automatically and run durable compilation through local Ollama. The worker persists pending drafts and uses bounded retries and recoverable leases. Start `bun run watch:review` for the loopback-only operator UI. It previews validated snapshots, records explicit semantic approval and reruns publication gates in a separate action. See [watcher commands and snapshot format](WATCHER.md) and [compiler usage and caching](COMPILER.md).

## 6. HTTP API and alerts

`apps/api/src/index.ts` starts Bun HTTP. The production handler serves the Vite build and static workers on the same origin as Hono. `GET /health` checks process availability. The `/api/v1` routes expose authorities, published exams, posts, rules, historical changes, evidence document metadata, and pending calendar entries. PostgreSQL is a separate integration check. Watcher and alert state use separate SQLite files.

`AlertPanel.tsx` maintains an optional browser-local profile and watchlist. Basic age and qualification checks use the same engine. Sync uses a bearer key and a preference revision to detect concurrent changes. Background matching requires distinct consent and sends only the typed eligibility fields used by that feature. Names, applicant documents, raw OCR and image files stay local. Web Push requires the browser permission, VAPID configuration, subscription registration and a worker. The dispatcher uses reviewed snapshots and durable delivery claims for reminders, corrigenda and possible matches. It handles explicit throttling with bounded retries and removes expired subscriptions.

See [API routes and payloads](API.md), [alert setup](ALERTS.md), and [security and privacy](SECURITY_PRIVACY.md).

## 7. Environment variables by feature

| Feature                           | Settings                                                                                                                                                                                                                                                                                                                        |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Browser preflight                 | None.                                                                                                                                                                                                                                                                                                                           |
| API and production static hosting | Optional `HOST`, `PORT`, and `WEB_ROOT`. Default API bind is loopback port 3000.                                                                                                                                                                                                                                                |
| Public watcher                    | Optional `WATCHER_DB_PATH` and `WATCHER_INTERVAL_HOURS`. Defaults are `.rejectionguard/watcher.sqlite` and six hours.                                                                                                                                                                                                           |
| Compiler                          | `LLM_PROVIDER` defaults to `ollama`. Local Ollama uses `OLLAMA_BASE_URL` and `LLM_MODEL`, with a running local server and installed model. Hosted choices use `GEMINI_API_KEY`, `GROQ_API_KEY`, or `OPENROUTER_API_KEY` and a provider-specific model. `OCR_LANGUAGES` selects installed Tesseract packs for public notice OCR. |
| Alert sync and push               | Sync defaults to disabled. Only `ALERTS_SYNC_ENABLED=true` enables it. `ALERTS_DB_PATH` selects storage. Configure `VAPID_SUBJECT`, `VAPID_PUBLIC_KEY`, and `VAPID_PRIVATE_KEY` for push. Generate keys with `bun run alerts:keys`.                                                                                             |
| PostgreSQL check                  | `DATABASE_URL` for the separate database integration test.                                                                                                                                                                                                                                                                      |
| Container TLS                     | `RG_HOSTNAME` for the optional Caddy profile once there is an approved deployment and configured DNS.                                                                                                                                                                                                                           |

See [environment example](../.env.example). Keep private keys and real applicant records out of the repository and chat.

## 8. Verification and deployment

Run `bun run typecheck`, `bun run lint`, `bun run format:check`, `bun run build`. `bun run benchmark:smoke` runs deterministic extraction replay and synthetic validation. Benchmarks use a manifest of public notices and need independently reviewed ground truth to establish official extraction quality. Current limitations and observed results are in [the evidence log](../evidence/LOG.md) and [evaluation results](../evidence/EVALUATION.md).

The production Dockerfile builds the web bundle and runs Bun as a non-root user. The production Compose file mounts a volume for SQLite and has optional watcher, alert dispatcher and TLS profiles. `bun run db:migrate` initializes or verifies the SQLite schemas. The root Compose file supplies the optional PostgreSQL test instance. CI verifies format, lint, strict TypeScript, migration, benchmark replay and container build. The separate scheduled watcher workflow has its own cached state. See [deployment, migrations and packaging](DEPLOYMENT.md) and [dataset methodology](DATASETS.md).

## 9. Document vault and ExamReady Kit

Open **Document vault** to save reusable originals explicitly, or use the session-only document tools. The encrypted IndexedDB vault keeps nonextractable AES and HMAC keys in memory during an unlocked session. A keyed digest detects duplicate original bytes without storing a plaintext original hash. The vault enforces a storage budget, clears active preview URLs on exit and supports deleting individual originals.

From an examination detail screen, choose **Prepare documents** for the selected post. ExamReady derives the checklist from that pinned rule version. For each requirement, choose a saved vault original or select a file for the current session. Review the output's measured dimensions, bytes and official citation. Confirm legibility and correctness before downloading a verified copy. ZIP export includes only selected verified copies and a manifest. The manifest records examination, post, version, rule IDs and original and output hashes. Use **Check for revised rules** to flag affected in-session copies as outdated and open the revised version for regeneration. A previously downloaded file is outside browser control. Coverage and unresolved manual checks remain visible in the report.

See [browser processing and preparation](BROWSER_PROCESSING.md).

The selected ZIP also includes a readable document checklist and the pinned application preflight report. To include completed checks, run preflight and open ExamReady from its report. Otherwise the exported report explicitly records `NOT_RUN`. Switching to a new rule version clears that earlier result. A reviewed document requirement can reference a matching certificate rule through `preparation.certificateRuleId`. The kit requires a passing preflight check for that certificate and the applicant's confirmation that the prepared file is the one checked. Certificate authenticity and document legibility still require human verification.
