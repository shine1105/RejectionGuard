# RejectionGuard owner input checklist

The audit needs no secrets, private applicant data or deployment access. Use these gates to select and verify later phases.

## Data already available

- Archived SSC CGL 2024 original notice reference and manually encoded Auditor and Accountant C&AG rule subset in `apps/web/src/preflight/catalog.ts`. This snapshot has incomplete coverage.
- Public notice manifest in `datasets/notifications/sources.json` with source IDs, URLs, hashes, and development and held-out assignments.
- IBPS and UPSC source adapters and representative listing fixtures.
- Existing synthetic applicant dataset, synthetic OCR PDF and generated image fixtures, plus a versioned synthetic API seed. The ground-truth directory currently contains format instructions.

## Data Codex can collect or generate after phase approval

- Find and hash official public notice PDFs, linked instructions, amended schedules and corrigenda for the approved exam, year and posts. Record authority, URL, retrieval date, publication date, hash, applicable post and notice relationship.
- Extract PDF page text and local OCR for public notices, propose structured candidate rules, and assemble side-by-side citations and candidate diffs for review.
- Create clearly labeled synthetic photographs, signature-like test strokes, documents and PDF fixtures. Cover bytes, formats, dimensions, blur, background colors, multiple faces, rotation, page count, corruption and a test-only digital signature. Use generated or appropriately licensed materials for face fixtures.
- Build synthetic corpus manifests, applicant scenarios, benchmark commands and expected results. Keep synthetic metrics separate from official metrics.
- Draft configuration templates and local deployment checks using placeholders. The browser-only workflow requires no credentials.

## Independent owner or designated reviewer verification

- [ ] Select the pilot authority, exam year, exact post codes and scope. For the first integration phase a synthetic published notice can verify software behavior. A real pilot needs an authoritative public source.
- [ ] Verify the applicable official notice, portal instructions and complete corrigendum chain. Confirm conflicting dates, post scope, and version precedence against official evidence.
- [ ] Approve candidate rules individually for meaning. Check cited source ID, page, exact quotation, typed fields, conditions, inclusive/exclusive bounds and applicability. Record missing categories and unsupported rules. Approve a coverage claim separately.
- [ ] Review document constraints and distinguish measurable geometry, MIME, extension, file size, page count and DPI from subjective quality or mandatory live capture. Confirm whether crop, rotation, conversion or PDF rewriting is permitted by the official rules.
- [ ] Provide independently reviewed development and held-out ground-truth labels as `datasets/ground-truth/<source-id>.json` according to [dataset format](DATASETS.md). Preserve corpus split, source SHA-256, citations, unsupported rules and reason for exclusion. Have a reviewer independent of candidate generation approve held-out labels before scoring.
- [ ] Confirm official benchmark model, OCR settings and quality gates. Assess scan failures and incorrect passes on representative scenarios. Synthetic replay is sufficient for a pipeline smoke test.
- [ ] Designate who can review and who can publish. Approve real notice publication only after the completeness and interpretation checks.

## Configuration the owner may set privately

| Feature                                        | Local input or decision                                                                                                                                                                                 |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Browser preflight, local vault and preparation | No server credentials. Future vault passphrases are entered in the browser.                                                                                                                             |
| Local model                                    | Choose and install an Ollama model and configure `LLM_PROVIDER`, `LLM_MODEL`, and `OLLAMA_BASE_URL` as needed. Configure local Tesseract language packs and `OCR_LANGUAGES` for scanned public notices. |
| Hosted public-notice compiler                  | Only if approved, put the matching Gemini, Groq or OpenRouter API key into local environment configuration. Use public notices exclusively.                                                             |
| SQLite                                         | Optional `WATCHER_DB_PATH` and `ALERTS_DB_PATH` for writable isolated paths. For deployment, approve volume, backup and restore ownership and frequency.                                                |
| Optional PostgreSQL smoke                      | Configure `DATABASE_URL` in the local test environment if this integration should be tested.                                                                                                            |
| Optional alert sync and push                   | Decide `ALERTS_SYNC_ENABLED`, generate VAPID keys locally, set `VAPID_SUBJECT` and keep the private key private.                                                                                        |
| Hosted deployment                              | Set target and hostname, `RG_HOSTNAME` for optional Caddy, TLS and DNS access, firewall, operator access and runtime secrets through the approved host configuration.                                   |

Never provide real applicant Aadhaar cards, PAN cards, signatures, private certificates, vault passphrases, full environment files or private keys in chat or for testing.

## Decisions and manual approvals

- [ ] Approve each phase before implementation. First decision is whether to implement published-notice preflight with synthetic fixtures and whether to name a real pilot now.
- [ ] Approve expanded rule scope and evidence presentation before expanding the wizard.
- [ ] Approve model/provider, allowed hardware and rate limits, admin authentication and reviewer roles before durable intake and review.
- [ ] Approve vault unlock, lock timeout, recovery/export and storage retention policy. Confirm sensitive identity records are excluded from default persistence.
- [ ] Approve quality floors and allowed photo transformations. Choose conservative handling for PDF rewriting and signature indicators.
- [ ] Approve ZIP scope and manifest fields, including whether to export the report and what personal metadata to omit.
- [ ] Approve hosting, permitted recipients for sync/push, operational monitoring and retention, security acceptance criteria and release date.
- [ ] Explicitly approve any paid service or billing change, and any commit, push, merge or deployment.

See [remaining work and phase gates](REMAINING_WORK.md).

## Inputs still required for release verification

- Designate an independent reviewer for the official held-out corpus and provide approved rule labels. The benchmark gate currently stops at `datasets/ground-truth/upsc-nda-i-2027.json`. Approve the model and OCR configuration for generating predictions after labels are frozen.
- Name an exam, year, exact post and authoritative notice chain for a real pilot. The completed browser workflows were verified with synthetic applicants and documents.
- For a hosted release, provide the approved target and hostname, decide whether to enable sync or push, name the backup and recovery operator, and approve deployment separately. Configure credentials directly in the target environment.
