# Codex evidence log

## Session

Date: 2026-12-08  
Phase: 0 — Foundation  
Task: Initialize the local repository and verify the API, database connection, and web shell.  
Prompt summary: Begin implementation using the approved RejectionGuard design preview and explain how to open the Git project in Codex.

### Codex contribution

Created the Bun monorepo, Hono API, React/Vite/Tailwind shell, Drizzle connection check, PostgreSQL Compose configuration, CI workflow, and developer documentation.

### Files created or modified

- Root workspace configuration, TypeScript config, lint and formatting configs, environment example, and lockfile.
- `apps/api/` and `apps/web/`.
- `.github/workflows/ci.yml`, `docker-compose.yml`, `AGENTS.md`, `README.md`, `docs/`, and this log.

### Developer review

The user approved the design direction and asked to start implementation. Code review is pending.

### Manual changes and reasons

No manual code changes reported.

### Tests executed

- `bun run format:check`, `bun run lint`, `bun run typecheck`, and `bun run build`.
- `bun run test` and `bun run test:db` against an existing local PostgreSQL instance.
- HTTP smoke checks against the running API and Vite development server.

### Actual test results

- Formatting, lint, both TypeScript checks, and the production frontend build passed.
- The default test run had one pass and one database test skipped before supplying the connection URL.
- The separate database run passed its Drizzle `SELECT 1` check.
- The running API returned HTTP 200 with `{"status":"ok"}`. Vite served the expected RejectionGuard title and application checklist module.

### Problems encountered

- GitHub could not resolve at initial clone time. Initialized local `main` and configured the GitHub origin. A subsequent remote ref check succeeded and returned no refs.
- Homebrew Node could not load a dynamic library. Verification used the installed Node 24 runtime from NVM.
- The sandbox denied shared-memory creation for a new local PostgreSQL cluster. An existing local instance accepted the read-only database test.
- Docker was unavailable. Compose and the hosted CI workflow were not executed.

### Architectural decisions

- Hono liveness and PostgreSQL connectivity are verified independently.
- Drizzle uses Postgres.js. Vite uses Node, while the API and tests use Bun.
- The frontend shell carries over the approved dotted gradient, checklist surface, and reduced-motion behavior.

### Remaining work

Review Phase 0, verify Compose and hosted CI in their target environments, and obtain approval for Phase 1. There are no commits or pushes from this session.

## Session

Date: 2026-12-08  
Phase: 1 — Shared rule schema  
Task: Define rules, supporting evidence, notifications, and validation results.  
Prompt summary: Continue implementation in the opened RejectionGuard project.

### Codex contribution

Added a Zod 4 workspace package with a 12-variant rule union, inferred TypeScript types, JSON Schema exports, synthetic fixtures, and unit tests.

### Files created or modified

- `packages/rule-schema/`, `docs/RULE_SCHEMA.md`, root `package.json`, `bun.lock`, and this log.

### Developer review

The user asked to continue after opening the project. Review of Phase 1 changes is pending.

### Manual changes and reasons

No manual code changes reported.

### Tests executed

Ran frozen dependency installation, formatting, lint, workspace type checks, the test suite with a local PostgreSQL URL, and a production frontend build.

### Actual test results

All 28 tests passed, including 26 schema tests and the existing API and database tests. Formatting, lint, strict TypeScript checks, and the Vite build passed.

### Problems encountered

An incremental Bun install left the Vite esbuild wrapper paired with a different native binary version. A clean frozen install using the copyfile backend restored a successful build. The initial type check also caught widened JSON fixture types in test expectations, which were corrected.

### Architectural decisions

Evidence quotation verification and semantic review use independent fields. Unsupported and ambiguous rules retain their quoted evidence. JSON Schema describes the portable structure, and Zod enforces cross-field constraints. Image limits use decimal kilobytes and fees use integer minor units.

### Remaining work

Review Phase 1. Phase 2 covers the dataset and benchmark harness. Official source collection and manual ground-truth review remain pending.

## Session

Date: 2026-12-08  
Phase: 2 — Dataset and benchmark harness  
Task: Provide a reproducible extraction benchmark and synthetic validation cases.  
Prompt summary: Continue with the next implementation phase.

### Codex contribution

Added versioned formats for official source metadata, manually reviewed rules, extraction predictions, and synthetic applicants. Implemented split-aware scoring and authored 20 synthetic cases with 40 expected check outcomes.

### Files created or modified

- `datasets/`, `packages/extraction-benchmark/`, `docs/DATASETS.md`, `README.md`, root `package.json`, `bun.lock`, and this log.

### Developer review

The user asked to continue with Phase 2. Dataset and scoring method review are pending.

### Manual changes and reasons

No manual code changes or ground-truth reviews reported. The official source manifest remains empty.

### Tests executed

Ran the full default test suite, type checks, lint, formatting, and the production build. Ran the CLI on an isolated synthetic fixture and verified that it rejects the empty official held-out split.

### Actual test results

33 tests passed, one database test skipped, and no tests failed in the default run. The CLI matched one synthetic rule exactly and rejected the empty split. No real extraction metrics were measured.

### Problems encountered

The previously used local PostgreSQL service refused connections on this turn. The unchanged database integration test was skipped by the default suite after the explicit connectivity attempt failed.

### Architectural decisions

Precision and recall use exact rule content. Field accuracy uses deterministic greedy alignment for remaining rules. The harness treats repeated predictions as separate items, prevents cross-split hash duplication, and returns null for metrics with no denominator.

### Remaining work

Collect official PDFs, register their hashes and splits, and manually review ground truth before reporting real extraction scores. Review Phase 2 before starting the Phase 3 notification compiler.

## Session

Date: 2026-12-08  
Phase: 3 — Notification compiler  
Task: Extract public notice text, compile structured candidates, verify evidence, and export benchmark predictions.  
Prompt summary: Continue with the next implementation phase.

### Codex contribution

Added the notification compiler workspace with direct official PDF import, page extraction and OCR fallback, section hints, AI SDK provider configuration, strict candidate validation, quotation verification, conflict flags, local cache, and run records.

### Files created or modified

- `packages/rule-compiler/`, `docs/COMPILER.md`, `README.md`, `.env.example`, `.gitignore`, root `package.json`, `bun.lock`, and this log.

### Developer review

The user asked to continue. Review of the Phase 3 code and extracted candidates is pending.

### Manual changes and reasons

No manual developer changes reported. Two candidate rules were prepared from the public SSC notice for replay testing. They are not official ground truth.

### Tests executed

Ran the full test suite with the local PostgreSQL URL, strict type checks, formatting, lint, and production build. Tested official URL import, real-PDF replay and cache reuse, a scanned synthetic page, a mock structured-provider exchange, failed-run recording, and benchmark input compatibility.

### Actual test results

All 40 tests passed, including PostgreSQL. Lint, formatting, type checking and Vite build passed. A replay of the one-page [SSC CGL reopening notice](https://ssc.gov.in/api/attachment/uploads/masterData/NoticeBoards/CGLE_Reopen_23062026.pdf) verified both quotations and kept both rules pending semantic review. The repeated run hit cache. Tesseract recovered the expected text from the scanned synthetic page. The benchmark accepted the real-PDF replay export.

### Problems encountered

The installed PDF wrapper exposes cleanup through its loading task. After correcting that call, PDF inspection succeeded. PDF.js emitted a font warning for the public notice, but the tested text was extracted. No live LLM credentials or reachable local Ollama service were available, so provider behavior was tested with a mock service.

### Architectural decisions

Native Poppler and Tesseract supply OCR. The CLI uses exact host allowlisting and rejects redirects. Runtime validation and review status are compiler-controlled. Phase 3 stores runs and cache locally, with an explicit replay mode for reproducible tests.

### Remaining work

Run live model extraction on a real notification and review the resulting rules before claiming end-to-end model accuracy. Official ground truth, database-backed rule versioning, and review operations remain pending. Phase 4 requires approval.

## Follow-up — No-cost defaults

On 2026-12-08 the user asked to keep the stack free to use. Changed the compiler default and environment example to local Ollama with the Apache-licensed `qwen3:4b-instruct` model. Documented local-only mode and the existing model-free inspection and replay workflows. The default resolved to the local endpoint without credentials. Lint, formatting, type checking, and 39 tests passed. The database test was skipped in this default run. Ollama was unavailable on this machine, so live local inference was not tested.

## Session

Date: 2026-12-08  
Phase: 4 — Deterministic validation engine  
Task: Implement evidence-backed validation for age, relaxations, qualifications, certificates, and deadlines.  
Prompt summary: Continue with Phase 4 using the no-cost local stack.

### Codex contribution

Added a browser-compatible TypeScript engine with strict applicant/context validation, post scoping, rule evidence gating, conflict handling, and result summaries. Added supporting evidence for applied age relaxations and 158 named validation tests, including all 20 synthetic applicant profiles.

### Files created or modified

- `packages/validation-engine/`, the shared check result schema, `docs/VALIDATION.md`, `README.md`, root `package.json`, `bun.lock`, and this log.

### Developer review

The user asked to continue with Phase 4. Code and business-rule review are pending.

### Manual changes and reasons

No manual changes reported. The tests use synthetic requirements and applicants.

### Tests executed

Ran the engine suite with Bun coverage, the full workspace test suite, strict type checks, lint, formatting, the Vite production build, and an explicit browser-target bundle of the engine.

### Actual test results

158 engine tests and 197 workspace tests passed. The PostgreSQL integration test was skipped because the local service was unreachable. Each engine source file reached at least 96.24% line coverage in the engine suite. Type checks, lint, formatting, both builds, and all 40 synthetic expected outcomes passed.

### Problems encountered

The initial workspace type check caught test expectation types that did not account for non-applicable certificates and JSON fixture status types. The test types were corrected and the checks rerun.

### Architectural decisions

Runtime input validation uses the existing Zod schemas. The engine consumes an effective, approved rule snapshot. Date calculations use explicit cut-offs and evaluation clocks. Incomplete coverage blocks an overall PASS. No hosted calls or paid dependencies were introduced.

### Remaining work

Review this phase before Phase 5. Identity matching, image checks, and applicant UI integration are later work. The engine returns REVIEW for rule types it cannot currently evaluate.

## Session — Phase 5 identity matching

Date: 2026-12-08  
Task: Continue and verify the deterministic browser-local name matcher and identity validation.

- The matcher handles normalized names, reordered tokens, expanded or missing initials, joined or split names, spelling differences, and limited Hindi and Tamil transliteration to Latin. It uses a local code-point Levenshtein implementation and symmetric Jaro–Winkler scoring.
- The engine compares confirmed application and document fields under approved, evidence-backed rules. Possible name variations require manual confirmation. Results preserve page evidence and omit applicant names and dates.
- The continuation retained the existing Phase 5 implementation and tightened normalization so unexpected symbols and detached combining marks trigger review. Added two synthetic regression cases and linked the identity guide from the README.
- The full Bun suite passed 281 tests with zero failures. The PostgreSQL integration test skipped because no local server was listening and no database URL was configured. The focused coverage run passed all 242 tests. Both matcher source files and the identity comparator reached 100% line coverage. The earlier Bun module loading error did not recur.
- Strict type checking initially caught a potentially undefined token in the leading honorific loop. The loop now handles an empty token list explicitly.
- Workspace type checks, ESLint, Prettier, the Vite production build, and the explicit browser-target validation engine bundle passed.
- Transliteration is limited to common Hindi and Tamil patterns. OCR and applicant confirmation screens are outside Phase 5.

## Session — Phase 6 browser document and image processing

Date: 2026-12-08  
Task: Implement the approved browser-only document reader and image tools.

- Added `@rejectionguard/doc-reader` for deterministic field extraction, masking and confirmation, and `@rejectionguard/image-checker` for byte-based format detection, measurements, evidence-backed checks and corrected copies.
- Added a local web panel for PDF or image OCR, field confirmation, photo and signature measurements and corrected downloads. The app ships local OCR language packs, PDF support files and a versioned MediaPipe face detector. Original files and raw OCR text stay in browser memory.
- Six synthetic unit tests cover extraction, identifier masking, confirmation, image format signatures, background estimates and evidence gating. The full Bun suite passed 287 tests. The PostgreSQL test skipped because no database URL was configured.
- English OCR was exercised with a synthetic PDF. Hindi and Tamil language packs are bundled, and multilingual field labels are covered by unit tests. Face and background readings are estimates and the browser photo fixture exercises the no-face path.
- The headless Chrome privacy regression passed. It verified PDF OCR and confirmation, local face analysis, and a correctly sized JPEG download. Requests observed by the test were static same-origin GETs. Local storage, session storage, and IndexedDB had no entries. The test inspects the download directly so the browser security policy can continue to block Blob fetches.
- Workspace type checks, lint, formatting and the Vite production build passed. The build was retried after the esbuild subprocess stopped. Generated browser runtime assets and test reports are excluded from lint and formatting.

## Session — Phase 7 core preflight workflow

Date: 2026-12-08  
Task: Implement the approved examination catalog, evidence viewer, applicant profile, preflight wizard, report, and print-to-PDF.

- Adapted the saved design preview’s dotted navy hero, light sample button and checklist. Added searchable examination cards, post selection and direct links to evidence pages.
- Seeded the catalog from the original SSC CGL 2024 notice for the Auditor and Accountant C&AG posts. Recorded age, qualification, application deadline, matriculation identity, and signature evidence. Live photo capture and incomplete notice coverage remain manual review. The archived snapshot omits amendments and the remaining posts.
- Integrated confirmed browser-local OCR fields and validated signature measurements. The sample uses a synthetic applicant and a historical clock. The blank flow evaluates the current clock. Reports exclude raw applicant fields and can be rechecked or printed.
- The full Bun suite passed 288 tests. The PostgreSQL integration test skipped because no database URL was configured.
- Strict workspace type checks, ESLint, Prettier, and the Vite production build passed. The build recovered from native compiler and filesystem timeouts using a verified copy of the pinned esbuild binary and staging the local runtime directly in the build output.
- Both new Playwright preflight cases passed, including a 390 px viewport, the official evidence link, historical and current evaluation clocks, a generated PDF, and a recheck that caught a changed date of birth. The workspace preview returned a filesystem read timeout while serving English OCR data during the existing privacy test.
- Rebuilt into a local temporary directory and served that production output on loopback. All three unchanged Playwright tests passed in headless Chrome, including the OCR privacy regression.

## Session — Phase 8 watcher, calendar and corrigenda

Date: 2026-12-08  
Task: Implement polling, calendar extraction, document classification, deduplication, versioning and reviewed corrigendum publication.

- Added fixture-tested IBPS and UPSC source adapters, a six-hour local scheduler, per-authority leases, source health, and an optional GitHub Actions polling workflow. SQLite stores public PDFs, extracted pages and approved snapshots. Manual import, association and publication use the local administrative CLI.
- Discovered dates retain their PDF URL, page and quotation and remain pending. The reviewed snapshot workflow checks quoted page evidence and expected base version before recording a diff. The web demo continues to use its archived snapshot. The watcher calendar and published versions are available through the API and CLI.
- A bounded live poll discovered five relevant IBPS links and three UPSC links, imported one PDF from each authority, and recorded healthy sources. Replaying extraction over the two stored PDFs yielded four candidates from page 1, including the IBPS registration range and UPSC application deadline and exam date. The PDF renderer emitted two font warnings. No live notice was published.
- Verified the read-only API against isolated SQLite state. Exam summaries, posts, rules, changes, calendar, and source metadata returned expected responses. Unknown IDs returned HTTP 404. The GitHub workflow was added to the repository and has not been executed in GitHub Actions.
- The full Bun suite passed 296 tests, including eight watcher tests. The PostgreSQL integration test skipped because no database URL was configured. Strict workspace type checking, lint, formatting and the production build passed.

## Session — Phase 9 eligibility matching and alerts

Date: 2026-12-08  
Task: Implement the approved local eligibility profile, watchlist, optional synchronization and opt-in background alerts.

- Added browser-local matching and watchlists, optional key-based account synchronization, and a separate consent action for sending the minimum background matching fields. Applicant documents and raw OCR never enter the alert API.
- Added VAPID Web Push subscription management, a service worker, and a local delivery loop. Deadline and amendment alerts derive from published watcher snapshots. A persistent delivery claim guards concurrent dispatch and repeated runs. Definitive throttling retries are bounded. Ambiguous delivery errors retain the claim to prevent repeat attempts.
- The full Bun suite passed 300 tests, including four alert tests with a synthetic sender that covered consent, reminder planning, concurrency, throttling, and expired subscriptions. PostgreSQL integration skipped because no database URL was configured. An isolated HTTP smoke test exercised sync-key creation and deletion, authorization, stale revisions, public VAPID configuration and subscription registration and removal. It sent no external push messages.
- All four Playwright tests passed against a local production bundle. The new browser test verified local matching and watchlist persistence, explicit sync and background consent, opt-out, and pulling settings from another device. Verified that a new alert database uses file mode 0600.
- Type checking, formatting and the production build passed. Workspace-wide lint passed with the pinned lint tools installed in a temporary directory after the workspace lint process stalled on local reads. Actual push receipt through an external browser push provider was outside the synthetic test.

## Session — Phase 10 release preparation

Date: 2026-12-08  
Task: Prepare the approved production release and record local verification.

- Added the non-root Dockerfile, optional Compose services and TLS configuration, same-origin static serving and HTTP security headers. Documented local and OCI Always Free hosting. Public sync defaults to disabled in the container.
- Added atomic SQLite schema migrations and a synthetic demo seed. Two migration runs preserved two watcher documents and one alert account from earlier-phase database copies and left both databases at schema version 2. Repeated demo seeding retained a single snapshot.
- Refreshed Zod to 4.6.6 and Vite to 7.3.8 to address dependency advisories. The lockfile audit fell from 15 advisories to three moderate findings in development-only transitive tools.
- The production Vite build, strict types and ESLint passed in an isolated copy of the release sources with Node 24. The workspace filesystem intermittently timed out while reading dependencies and writing Vite assets.
- All four Playwright tests passed against the production bundle and Bun HTTP server. The synthetic sample report appeared in 50.4 ms and the English PDF OCR flow reached the confirmation screen in 919.8 ms.
- Verified hashes for ten official PDFs from five authorities. The parser opened all 542 pages, with 521 yielding at least 30 characters. The synthetic replay verified all three emitted citations and recorded zero incorrect passes across three applicant scenarios. The full official extraction score requires owner-reviewed ground truth and local model predictions. See [evaluation results](EVALUATION.md).
- Updated the architecture, security, demo and deployment guides and release checks in CI. Cloud deployment, external TLS and actual Web Push receipt were outside the local verification.
- The final Bun suite passed 304 tests with zero failures or skips, including PostgreSQL. Prettier passed. A frozen production-only dependency install omitted the transitive development tools reported by the lockfile audit.
- The standalone production HTTP smoke check returned 200 for the home page, health, exam API, bundled English OCR data and service worker. The preferences endpoint returned 403 with sync disabled. The held-out benchmark command stopped at the first missing owner-reviewed ground-truth file, `upsc-nda-i-2027.json`.
- A rootless Podman retry built the Linux container from the patched lockfile. Inside the image, the process ran as a non-root user, both database migrations succeeded, and all six HTTP smoke responses matched expectations. Podman's OCI output dropped the Dockerfile health-check metadata. The health endpoint itself passed.

## Session — Blank applicant preflight and technical walkthrough

Date: 2026-12-09

- Removed the user-facing sample applicant, prefilled document and signature values, and historical replay clock. The archived preflight now starts blank and uses the current browser clock. Tests still use synthetic applicants.
- Added `docs/IMPLEMENTATION.md` with the applicant inputs, environment variables, application and data flows, validation semantics, operator workflow and deployment details. Updated the entry instructions and browser test to use manual applicant input.
- Workspace type checks, lint, formatting and production build passed in an isolated copy using NVM Node 24. Initial launches resolved to a Homebrew Node executable with a missing shared library. Bun tests reported 303 pass, zero failures and one skip because PostgreSQL was not configured.
- All four Playwright tests passed against the new production build using full Chrome for Testing in headless mode. The first run with Chromium Headless Shell passed three tests, and the face-detection assertion in the privacy test timed out. The full Chrome rerun passed the privacy test, including OCR, image analysis, and browser-local data checks.

## Session — Remaining work audit

Date: 2026-12-09

- Inspected application, shared packages, tests, datasets, evidence, schema migrations and deployment configuration. Added `docs/REMAINING_WORK.md` and `docs/OWNER_INPUT_REQUIRED.md` with feature status, acceptance criteria, risks and phase approval gates. No application implementation phase was started.
- Reran the baseline from an isolated copy with NVM Node 24. Strict type checks, lint, formatting and the Vite production build passed. The build emitted two dependency annotation warnings from Rollup. Bun reported 303 passed, zero failed and one PostgreSQL skip without `DATABASE_URL`. Full headless Chrome passed all four Playwright tests.
- Synthetic benchmark replay passed, with three verified citations out of three emitted rules, four candidate rules, and zero incorrect passes across three synthetic scenarios. Synthetic precision was 66.7%, recall 50%, and field accuracy 60%. Official benchmark labels, hosted operation and real push receipt were outside this audit.

## Session — Phase 1 published-notice preflight

Date: 2026-12-09

- Connected the examination catalog to the existing public snapshot and evidence APIs. The user loads published notices explicitly. Preflight pins the opened snapshot and selected post, displays its version, and resolves evidence links for both the original notice and corrigenda. Unavailable evidence retains its quotation and an unavailable-link message. Applicant processing stays local.
- The publication contract does not certify full requirement coverage, so published preflight retains a coverage review. The archived catalog remains available offline. No real notice was published for this phase.
- In an isolated copy using Node 24, strict types, ESLint, Prettier and the production build passed. Bun reported 303 passed, zero failed and one PostgreSQL skip because the database URL was unset. A seeded SQLite/API smoke returned HTTP 200 for a synthetic published snapshot and its cited document metadata.
- Full headless Chrome passed all six browser tests on the final build. The mobile-sized synthetic corrigendum regression verified post scoping, original and amendment evidence, missing evidence, and version pinning while the API advanced. Desktop coverage verified offline and malformed published-catalog fallback. Earlier runs caught a regression-test selector and a literal version placeholder in the report; both were corrected before the passing run.

## Session — Phase 2 rule-derived applicant forms

Date: 2026-12-09

- Added a deterministic planner and browser form for the pinned published snapshot and post. The form derives age, qualification, identity-source, category, relaxation, certificate and image inputs from applicable approved rules. Edits clear confirmation, named identity sources require separate confirmation, and image measurements stay browser-local. The archived wizard still uses its existing flow.
- Extended the engine input contract to distinguish unknown categories from explicitly inapplicable listed categories and partial certificate inventories from complete declarations. Existing callers retain their prior semantics. Unsupported requirements and incomplete overall coverage still produce review results. Published identity inputs use manual entry and existing session-only OCR is available through the separate browser tools.
- In an isolated copy with Node 24, strict type checks, ESLint, Prettier and the production build passed. Bun reported 305 passed, zero failed and one PostgreSQL skip because the database URL was unset. All six Chrome Playwright tests passed on the final build. The synthetic mobile-width corrigendum test covered post-specific inputs, category-dependent certificate visibility, unconfirmed and edited values, source identity comparison without printing names, and an undersized synthetic image. Earlier browser runs exposed assertion locator issues that were corrected.

## Session — Phase 3 durable intake and local review

Date: 2026-12-09

- Added watcher SQLite schema version 3 for compilation jobs, semantic approval records and publication links. The worker reconciles eligible stored public notice and corrigendum text by document and compiler configuration, fences expired leases, backs off failed attempts, and exposes manual retry. It uses local Ollama and stores only pending compiler results.
- Added a separately started, loopback-only operator interface with a generated session credential, same-origin mutation checks, quoted page evidence, validated snapshot diffs, explicit semantic approval and a separate publish action. Publication reuses existing source, quotation, post and current-version gates. Repeating publication returns the recorded version.
- Verified a version 2 SQLite upgrade with retained public notice data, job deduplication across two database handles, expired-worker recovery, retry exhaustion, audit records, and rejection of stale approval and changed preview payloads. A real Chrome smoke verified the authenticated review and publication flow using a synthetic notice and replayed candidate. A browser smoke initially exposed form Origin suppression under the first referrer policy. The final same-origin policy retained the mutation gate and passed.
- Frozen dependency install, strict type checks, lint, formatting, production build, isolated SQLite migration, empty-queue CLI startup, synthetic benchmark replay and all six browser tests passed. Bun reported 308 pass, zero fail and one PostgreSQL skip without a database URL. Live Ollama generation, real notice publication, shared multi-user operation and deployment were outside verification.

## Session — Phase 4 browser-local document vault

Date: 2026-12-09

- Added explicit browser-local storage for originals and confirmed OCR fields, classification by the user, local metadata and previews, encrypted IndexedDB records, keyed duplicate detection, inactivity and manual locking, per-file deletion and bounded storage. The sensitive identity classification remains session-only. The vault uses a five-minute idle limit and has no passphrase recovery.
- In an isolated copy, strict types, lint, formatting and Vite production build passed. Bun reported 308 passes and one PostgreSQL skip without a database URL. All seven Chrome browser tests passed, including ciphertext inspection, duplicate detection, idle lock, wrong passphrase, local preview and deletion. Initial verification caught filenames differing only by case, which was corrected before the passing checks.

## Session — Phase 5 exam-specific document preparation

Date: 2026-12-09

- Added evidence-backed, post-scoped preparation constraints to the shared rule schema and compiler, plus a browser-compatible planner and output assessor. Existing image rules map into the preparation plan. Image candidates can be rotated, resized, padded, cropped only when allowed, and encoded within bounded quality and byte limits. Outputs are measured again.
- Official certificate, identity, other-document images and PDFs are preserved verbatim. The browser measures PDF pages and surfaces signature indicators. Incompatible PDFs, missing required DPI, photograph age, conditions and mandatory live capture require review.
- Type checks, lint, formatting, production build and seven Chrome regressions passed. Bun reported 310 passes and one PostgreSQL skip. Two new planner tests cover post scope, exact size/aspect/extension checks, schema bounds and unresolved constraints. Exercise of the executor through ExamReady is recorded in Phase 6.

## Session — Phase 6 ExamReady Kit

Date: 2026-12-09

- Added a preparation workspace for the pinned examination and selected post. Users can select an encrypted-vault original or keep a file session-only, generate and remeasure a copy, review evidence and legibility, and choose individual or ZIP downloads. The manifest records rule version, document statuses and original/output hashes. Changed requirements are marked OUTDATED after a catalog version check and excluded from downloads.
- In an isolated copy, strict types, lint, formatting, the production build, and all eight Chrome tests passed. The synthetic mobile-width kit test covered image output dimensions and bytes, visual confirmation, individual and ZIP download, missing live capture, version invalidation and regeneration. Bun reported 310 passes and one PostgreSQL skip. No applicant files were used.

## Session — Phase 7 preparation and local release verification

Date: 2026-12-09

- Added synthetic signed, rotated and corrupt PDF fixtures, plus generated image cases for PNG, JPEG, WebP, backgrounds, blur and stylized faces. OpenSSL verified the detached CMS signature during fixture generation. The browser test exported the signed fixture byte for byte and rejected the corrupt file and out-of-range page count. Added bounded PNG/JFIF DPI checks and ZIP CRC and name validation.
- Ran all 313 Bun tests with a temporary loopback PostgreSQL 18 database. All passed with zero skips. Strict types, ESLint, formatting, production Vite build and ten Chrome tests passed. Browser coverage included a mobile-width kit using a saved vault original, local exports, outdated rules, file processing privacy and injected quota failure recovery. The synthetic extraction smoke passed with three verified emitted citations and zero incorrect passes across three scenarios.
- The full Dockerfile build stalled at dependency installation in the local rootless Podman VM. As a fallback, confirmed the cached production image's lockfile matched and overlaid the current source and production web bundle in a network-disabled image build. That container ran as non-root, migrated both SQLite stores, returned HTTP 200 for the home, health, exam API and OCR asset, and returned HTTP 403 for disabled alert sync. Responses included CSP. This verifies the runtime with lockfile-matched dependencies, not a fresh container dependency install.
- The held-out benchmark gate stopped at the first missing reviewed label, `upsc-nda-i-2027.json`, using an empty prediction file only to exercise the gate. No official scores were reported. Independent labels, pinned model predictions, live notice approval and hosted TLS, access, backup and recovery checks remain pending owner input.

## Session — Approved benchmark, OCR, export and local release decisions

Date: 2026-12-09

- Prepared hash-checked review packets for all ten official PDFs. The development packets include archived reference rules and the measured scan's six pending model candidates. Held-out packets retain blank reviewer and expected-value fields. No reviewer identity, approval or official accuracy score was added. Scoring now includes nested preparation values and reports independent page/quotation agreement separately from compiler-reported verification.
- Installed local Ollama, Poppler and Tesseract language data. Exercised the Vercel AI SDK with the approved local model and English, Hindi and Tamil OCR. Initial compiler v3 emitted no rules on the two-page development scan and the three-page IBPS text-layer probe. Compiler v4 produced nine candidates on the scan, emitted six pending page-matched rules and rejected three. OCR took 6.25 s and inference plus compilation 81.65 s. Runner peak RSS was approximately 110 MB and Ollama reported approximately 3.18 GB at completion. The synthetic unsupported-rule probe did not emit an unsupported rule. Manual inspection found inferred dates in the development output. The model is not finalized and no paid API was called.
- ExamReady ZIP now includes selected verified copies, a readable checklist, manifest and preflight report bound to the same examination, post and version. Report exports distinguish an unrun preflight. A linked certificate rule gates downloads on a passing applicable certificate check and user confirmation of the file.
- All 315 Bun tests passed with a temporary PostgreSQL 18 instance. Ten Chrome tests, type checks, lint, formatting, production web build and synthetic benchmark smoke passed. The revised Dockerfile reused Bun's populated cache for a frozen production install. The final Podman build and non-root runtime smoke passed, including absence of the Playwright development dependency, SQLite migration, health, catalog, OCR asset and disabled-sync responses. The new hosted CI job was authored but not executed here. No public deployment was performed.

## Session — Optional Gemini compiler command

Date: 2026-12-09

- Added `compile:gemini` for manual public-notice extraction with Gemini 3.5 Flash-Lite. The local Ollama baseline still uses its existing configuration. The configured key was loaded from the ignored local environment file and the Gemini SDK client initialized in an isolated checkout. No generation request was sent.

## Session — Development checkout test-file cleanup

- Removed 34 test files, test-only fixtures and Playwright configuration from the checkout at the owner's request. Archived them with the affected configuration at `/private/tmp/rejectionguard-test-backup-8h98c97d/tests-and-config.tar.gz`. Kept the app, demo seed, benchmark tooling and review datasets.
- Removed test scripts and browser test dependencies, updated CI and refreshed the Bun lockfile. Frozen install, type checking, lint, formatting, the production build and synthetic benchmark smoke passed in the isolated checkout. Historical test evidence remains above for reference.

## Session — Local Vite startup troubleshooting

- Direct Vite startup from the original checkout stalled. With Node 24 and the matching Vite esbuild 0.28.2 native executable supplied from the isolated copy, the original checkout served the home page and React entry at port 5177 with HTTP 200. Stopped the other startup attempts. No application source changes were needed.

## Session — Persistent local development checkout

- Plain Vite still stalled in the original Documents checkout after replacing two version-matched esbuild installation files. Original dependency files are retained at `/private/tmp/rg-esbuild-before-repair-hwd168ht`.
- Created a persistent source and dependency copy at `/Users/madhubalap/RejectionGuard-local` outside Documents. The ignored local environment file was excluded. Verified the exact Node 24 launch on port 5181. Vite started in about 1.2 seconds and served the home page, React entry and OCR asset. The diagnostic server then stopped.

## Session — Gemini watcher draft compilation

Date: 2026-12-10

- Added on-demand Gemini compilation of one queued official public notice into the existing review workflow. Synchronized the command and guide to the active local development copy. Checked startup on an empty temporary SQLite queue with no generation. A read-only Google model lookup using the local key returned HTTP 200 and reported generation support for Gemini 3.5 Flash-Lite. Billing tier was not checked and no generation request was sent.
- Frozen install, strict type checks, lint, formatting and the production build passed in the isolated checkout.

## Session — Preview pending Gemini drafts

Date: 2026-12-10

- Changed the operator preview to show proposed changes and actionable approval blockers for pending snapshots. The preview preserves the editable snapshot. Recording approval and publishing still validate the active base version, approved rules, source quotation and post mapping.
- Verified the saved 80-rule IBPS draft against a consistent database copy. Preview returned HTTP 200 with pending and unverified findings and wrote no approval. A synthetic clean snapshot passed preview, explicit approval and separate publication. Strict type checks, lint, formatting and production build passed. Synchronized the fix to the local development copy.

## Session — Persist operator draft edits

Date: 2026-12-10

- Changed the review preview action to save valid edits in the current job and reload them when the draft is reopened. Saved revisions reject stale edits and stale approval forms. The UI reports the saved revision and shows rule statuses from the saved draft. The original compiler candidates are retained in the job. The SQLite schema is unchanged.
- On a copy of the IBPS watcher database, preview saved a revision, reduced the pending count for a simulated edit, and restored it after reopening without recording an approval. A synthetic regression confirmed revision-bound approval and separate publication. Type checks, lint, formatting and build passed. Synchronized source to the active local development copy.

### 2026-12-10 — Ollama continuation across providers

- Added opt-in `COMPILER_SKIP_READY_DOCUMENTS=1` so the worker skips documents with an existing ready draft, including drafts created with another provider.
- Synced the three compiler source files to the active local checkout. Verified that Ollama claimed Specialist Officer job 9 and that job 8 shares its document with ready Gemini job 1. Jobs 10–14 were queued at verification. No approval was recorded.
- Local checkout lint and production build passed with NVM Node 24.22.3. Vite reported existing Rollup warnings for dependency comments. The original checkout hit Bun's current directory error. Homebrew Node in the local checkout could not load its simdjson library.
- No test files were present in the active checkout. The live queue provided the runtime check.
- Full TypeScript check also passed in the active local checkout with NVM Node 24.22.3.

### 2026-12-17 — Applicant name checks

Added five synthetic application and certificate comparisons in `tests/name-match.test.ts`. All five passed (10 assertions), including manual review flags. Typecheck, lint, benchmark:smoke and the production build passed in a temporary source copy using dependencies from RejectionGuard-local with an identical bun.lock. Bun could not read the original working directory. Vite's default config loader could not write through the dependency symlink, so the successful build used `bun run build --configLoader runner`. No browser walkthrough or live notice verification was performed. The bundled SSC CGL 2024 demo is archived.

### 2026-12-18 — Phase 7 benchmark review status

Added `bun run benchmark:status` and documented its limits. All ten packets matched manifest metadata and had sequential page indexes. The command exited 1 as expected because all five development and all five held-out labels are missing. No official scores were produced. Independent review, model finalization and approved hosted verification remain outstanding.

In a temporary source copy with matching lockfile dependencies, typecheck, lint, production build with Vite's runner config loader, synthetic benchmark smoke and five name tests passed. Five isolated synthetic CLI checks passed for valid input, out-of-range evidence, pending review, wrong label hash and broken packet pagination. No applicant data, paid services or deployment were used.

### 2026-12-21 — Phase A local stabilisation

- Used `~/Developer/RejectionGuard` on main at 4a16a9d. Preserved the existing formatting edits in the two watcher source files. The recorded temporary archive could not be located. Recovered 17 distinct Bun test files and three missing fixtures from local Phase 7 image 82af18137dfd, excluding macOS metadata. Updated stale preview tests for revision-bound saves and citation blockers. Recreated browser coverage and added regressions for revision safety, cross-provider job skipping, scoring, and disabled sync. This is not an exact reconstruction of the archived file set.
- Added the example environment, Node 24 version file, combined local startup, test scripts and CI steps for Postgres and Chromium. Sync now requires explicit opt-in. With in-memory SQLite, `bun run dev` served Vite on port 4299 and proxied both the catalog and alert config to port 4298. The check stopped the session with SIGINT.
- Homebrew Node failed loading simdjson. Verification used NVM Node 24.22.3 and Bun 1.2.18. Vite's installed esbuild 0.28.2 executable initially stalled. Replacing its two local hard links with separate byte-identical executable copies resolved the build. This machine-local repair is outside source control. The first browser run against a previous build was excluded from the final results.
- Frozen install, strict TypeScript, ESLint, Prettier, production build and synthetic benchmark smoke passed. The build emitted dependency annotation warnings. The synthetic replay reported zero incorrect applicant passes. Bun passed 328 tests across 19 files, 783 assertions, zero skips or failures, with a disposable loopback PostgreSQL 18.3 cluster. Playwright passed 20 Chromium checks across desktop and emulated mobile against the new production bundle after fixing a test selector. Scenarios included OCR with a generated image, signature preflight, local vault encryption and deletion, pinned published evidence, version changes, report export and local watchlists. These checks do not establish physical-device compatibility or universal network privacy.
- Local Podman built the Dockerfile and ran the non-root image. Checked test dependency isolation and SQLite migration on ephemeral storage. Health, homepage, exam list and English OCR data returned HTTP 200. Disabled preferences returned 403. Stopped the temporary container and VM. No live polling, hosted model calls, deployment, Git commit or push. Hosted GitHub Actions and the Docker runner remain unverified. Phase B was not started.

### 2026-12-22 — Phase B departmental pilot awaiting review

- Imported the seven-page UPSC CBI DSP LDCE 2027 notice through the watcher into the isolated, ignored .rejectionguard/phase-b-cbi.sqlite database. UPSC listed no additional downloads at inspection. The scope is restricted to departmental applicants. The dated DoPT rules on Gazette page 15 are essential. The two document hashes and exact source URLs are pinned in packages/watcher/src/pilot.ts. Only this pairing can supply the additional Gazette evidence. The polling allowlist is unchanged. See [pilot review instructions](../docs/PILOT.md).
- Gemini was not configured in the primary checkout. Used local Qwen3 4B Instruct with Ollama cloud features disabled. The initial third batch timed out at 90 seconds. Extended local requests to 240 seconds, retained the hosted limit and the worker ceiling, and retried with an 8192-token Ollama context after queue backoff. The PDF parser warned about an undefined font function. Stored pages and the 15 proposed citations were checked for textual matches. Reviewers still need to check the visual originals.
- Job 1 completed on attempt two with eight date candidates and 16 rejected candidates. Saved a separate, manually assembled revision 1 with 15 pending rules including age, graduation, category relief, departmental service and manual checks. Original output remains available in review. Verified the authenticated review page on a temporary SQLite backup with both PDF links and no approval. No approval or publication exists in the pilot database.
- Typecheck, lint, formatting, production build, synthetic benchmark smoke, 330 Bun tests including temporary PostgreSQL 18 and 22 Chromium checks across desktop and mobile emulation passed. The pilot rehearsal verified pending rules remain inactive, a four-check baseline passes with overall REVIEW, and isolated age, qualification and deadline failures. A questionable signature background and unconfirmed relaxation require REVIEW. Browser tests rejected corrupt image bytes and exercised an explicit format failure only on fictional requirements. There is no complete eligibility PASS or confirmed signature-format limit for this pilot.
- Human review, final amendment and portal checks, approval, publication and a post-publication preflight are outstanding. No independent benchmark labeling, hosted inference, paid services, deployment or Git publication occurred.

## 2026-12-22 · Pilot review and independent label preparation

Added per-rule decisions for saved drafts, revision checks and the pilot:review shortcut. An authenticated request against a temporary SQLite copy returned HTTP 200 with 15 selectors, both pilot PDF links, revision 1 and zero approvals. The original remains pending human review and unpublished.

Typecheck passed after correcting the pending test fixture. Lint, format:check, build and benchmark:smoke passed with zero incorrect smoke passes. Bun reported 329 passed, one optional PostgreSQL connectivity test skipped and zero failed. Browser tests passed 22/22. Git diff whitespace check passed.

Prepared five blank held-out worksheets outside ground-truth. The benchmark:status command exited 1 because both splits have 0/5 labels. Official scoring remains pending independent review. The current official extraction runner restricts execution to development with Ollama. No Gemini score, deployment or paid service was initiated.

## 2026-12-23 · Cloudflare Pages and D1 local verification

Built the Pages Worker and read-only D1 export in the Developer checkout. Wrangler 4.177.0 ran against a temporary local D1 database with the synthetic exam. HTTP checks passed for health, exam list, detail, rules, posts, changes, document metadata, authorities, disabled alert configuration, empty calendar, static CSP and rejected POST. Tests cover Unicode chunk reconstruction, exclusion of draft and raw page content, incomplete imports, unreviewed rules and generic database failures.

Typecheck, ESLint, Prettier, git diff whitespace check, Pages build and smoke benchmark passed. The benchmark reported zero incorrect passes. Bun ran 331 passing tests with the optional PostgreSQL test skipped. All 22 browser tests passed against the existing local app. The Wrangler smoke check was separate. No hosted D1 database was created or tested. The pilot remains unpublished. Calendar candidates remain pending and excluded. No billing, commit, push or deployment.

## 2026-12-23 · Approved synthetic Cloudflare release

Cloudflare reported no account subscriptions. Imported one synthetic exam into the empty rejectionguard D1 catalog and deployed the isolated Pages build at https://rejectionguard.pages.dev on main via direct upload. No billing changes or GitHub push. Wrangler project creation failed, so the Pages API created the project. Typecheck, lint, formatting and Pages build passed. Bun passed 331 tests with one optional PostgreSQL skip.

An initial catalog HTTP 522 cleared on retry. Production health, list, detail, changes, posts, rules, document metadata and alert configuration returned 200. Sync disabled. Chromium verified CSP and opened the synthetic post through the live catalog at widths 390 and 1366. The deployment-specific hostname a9c75a5d.rejectionguard.pages.dev failed the curl TLS handshake. Use the verified production hostname. No real exam was imported.

## 2026-12-23 · Pilot publication check

Both the main Pages hostname and the deployment hostname returned HTTP 200 for health and exams on recheck. The secondary TLS issue cleared. Both catalogs contained the synthetic demo only. No remote data changed during these checks.

Job 1 revision 2 has a recorded approval and local publication. The read-only checker compared the published rules with the saved revision and ran synthetic cases using original evidence. Age, qualification and deadline failures were isolated. Signature background and category relaxation triggered manual review. The deadline boundary passed. Four baseline checks passed but the overall status remained REVIEW. Seven rules require manual interpretation. An in-memory D1 import verified 15 rules and metadata for both sources. The UPSC examination page listed no additional downloads during this check.

Typecheck, lint, format check, Pages build and git diff whitespace check passed. Bun reported 331 passed, one optional PostgreSQL skip. Official scoring remains blocked by missing independent labels (0/5 held-out).

## 2026-12-23 · Automatic catalog loading

Removed the manual load step. The archive remains available during a request. A failed request offers Retry while preserving the search. Published entries appear first and the fictional demo is labelled separately. Updated the catalog instructions and browser regressions.

Typecheck, lint, format check and Pages build passed. Bun reported 331 passing tests and one optional PostgreSQL skip. All 24 browser tests passed. A separate temporary Wrangler D1 import combined the approved local pilot and synthetic seed. Chromium at 390 and 1366 pixels showed three cards including the bundled SSC archive, no horizontal overflow, and no manual load button. The DSP post opened at both sizes. This check used local D1 only.

## 2026-12-23 · Approved combined catalog release

Verified the production DB binding and empty account subscriptions. Wrangler import output did not parse as JSON. A direct D1 read confirmed both published records before Pages deployment 8d0d02e5. The previous catalog release was 798b2878-e9d8-41d3-b98b-5b5812942c58. Chromium at 390 and 1366 pixels verified three automatic cards, no manual load button, no horizontal overflow and successful DSP post selection on https://rejectionguard.pages.dev. No GitHub push or plan change.

## 2026-12-24 · Live-test fixes verified locally

1. **Qualifications.** Added six education levels and an optional degree name in both forms. The engine normalizes known level labels and routes unmatched levels, conflicting degree names and uncertain equivalences to REVIEW. Explicit percentage, subject, completion and result-status checks still apply to matched credentials. Engine and desktop/mobile browser tests passed for B.Sc, B.A and B.Tech with Bachelor's. The initial suite caught an outdated diploma assertion. Updated that assertion and three synthetic expectations to REVIEW. The pilot rehearsal passed.
2. **Report titles.** Used instruction text and type-specific labels for requirements and evidence. Desktop/mobile tests found the photograph instruction and no raw experience, document or generic manual headings. Checked all 15 pilot report headings with the Pages emulator, including photo capture, service, rank and conduct.
3. **Automatic and manual checks.** Split PASS and FAIL results from REVIEW items. Manual ticks remain in memory with their report and never change the status. Engine tests passed for missing, 0, 47, 48 and 49 service months. Browser tests verified the 48-month minimum, the 47-month failure, one of four ticks, history navigation and reset on recheck. Service duration uses confirmed completed years and additional months at the stated cutoff. Rank and conduct remain manual.
4. **Routes and refresh.** Added catalog, examination, preflight and report routes. The local server and Pages rewrite serve the app shell for exam paths. Local HTTP tests passed. Chromium back/forward and refresh passed. A temporary Wrangler D1 instance served the CBI pilot at 390 and 1366 pixels without horizontal overflow. Both restored the labelled result summary on reload. Browser history contains public references and individual result statuses, which can reveal outcomes. It excludes entered values, files, personalized feedback and ticks. A fresh report link without matching history requires a new check.
5. **Coverage guidance.** Reworded the exam banner, report reminder and ExamReady guidance to explain which items to check against the notice. Both browser sizes passed the new guidance assertion.

Typecheck, lint, formatting, the Pages production build including the Vite build, benchmark smoke and git diff whitespace checks passed. Bun reported 344 passed, 0 failed and one optional PostgreSQL connectivity test skipped. Playwright passed 26/26 desktop and mobile Chromium tests. All checks were local. No deployment, remote D1 update, commit or push.

## 2026-12-24 · Approved Pages deployment

Cloudflare confirmed production deployment 1dca0603 on rejectionguard.pages.dev with the existing D1 binding and no paid subscriptions. Uploaded the tested Pages build including the SPA rewrite. No remote D1 writes or GitHub push. Post-deployment requests from this environment repeatedly hit connection resets during TLS on the primary and deployment hostnames. Live browser verification remains inconclusive. The earlier browser and Wrangler results are local only.

## 2026-12-24 · Enhancement 1

Profile comparison runs locally for each published post. Added service years to the device profile and excluded them from sync. Tests exercise all three groups and absent inputs. Results cover profile criteria only.

Typecheck, lint and Pages build passed. Bun reported 345 passed and one optional PostgreSQL skip. No deployment.

## 2026-12-24 · Enhancement 2

Added India-time countdowns and client-side ICS downloads on cards and details. Tests cover midnight, cutoff, application ranges, fee and exam dates, tentative status and line folding. Only recorded approved dates are exported.

Typecheck, lint and Pages build passed. Bun reported 347 passed and one optional PostgreSQL skip. No deployment.

## 2026-12-24 · Enhancement 3

Added the version timeline, historical evidence links and Updated badges using the notice publication date in India. Tested the 14-day cutoff and missing history. Added a browser regression with two synthetic versions.

Typecheck, lint and Pages build passed. Bun reported 348 passed and one optional PostgreSQL skip. No deployment.

## 2026-12-24 · Enhancement 4

Added the monthly calendar route, tentative and pending labels, approved date export and fallback for older empty catalogs. Tested monthly ordering, exclusion of pending rules and D1 output.

Typecheck, lint and Pages build passed. Bun reported 349 passed and one optional PostgreSQL skip. No deployment.

## 2026-12-24 · Enhancement 5

Added a labelled synthetic preflight with an independent blank-form reset. Sample records use the normal form and validation path. Tested the form adapter and added browser coverage for archive and published flows.

Typecheck, lint and Pages build passed. Bun reported 350 passed and one optional PostgreSQL skip. No deployment.

## 2026-12-24 · Enhancement 6

Added readable exam paths, legacy hash and ID replacements, route suffix preservation and ID fallback for collisions. Tested the CBI slug and ambiguous codes. The preceding desktop/mobile suite passed 32 tests including zero requests during profile matching, timeline comparisons and synthetic reset.

Typecheck, lint and Pages build passed. Bun reported 351 passed and one optional PostgreSQL skip. No deployment.

## 2026-12-24 · Enhancement 7

Added How we verify using current public metadata, excluding the demo. Tests separate quote verification from approval and reject invalid benchmark ratios. No benchmark JSON was present under evidence/benchmarks. Results are reported as not yet measured.

Typecheck, lint and Pages build passed. Bun reported 353 passed and one optional PostgreSQL skip. No deployment.

## 2026-12-24 · Combined branch verification

The first local Pages smoke test found an HTTP 308 from /calendar to home. Removed the explicit index rewrite from the build and used the Pages SPA fallback. Rebuilt and verified /calendar, /how-we-verify, the CBI slug and its sample report in the local Pages and D1 emulator at 390 and 1366 pixels. Both layouts fit without horizontal scrolling. The local pilot showed 15 published rules, 15 recorded approvals and a 100% verified-quotation rate. No benchmark results were available. These figures describe the pilot records only.

Final typecheck, lint, format check, Pages build and whitespace checks passed. Bun reported 353 passed, 0 failed and one optional PostgreSQL skip. All 36 desktop and mobile browser tests passed. The smoke benchmark reported zero incorrect passes. Legacy redirects, browser downloads, profile network isolation, missing profile inputs, synthetic record reset and historical page references were exercised. Branch feature/exam-discovery retains the existing uncommitted workspace changes. No remote data changes, deployment, commit or push.
