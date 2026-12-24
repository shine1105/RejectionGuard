# Release security and privacy review

Scope covers browser document handling, public-notice downloads, reviewed publication, synchronization, Web Push and the production HTTP boundary. Findings concern the checked code and exercised paths.

| Boundary              | Control                                                                                                                                                                                  | Verification                                                                                                 |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Browser file handling | Applicant files are passed to local OCR, PDF and image workers. Confirmed values stay in browser memory during a preflight. OCR identifiers are masked before fields are presented.      | A synthetic Playwright test checks network methods, same-origin resources, storage and the downloaded image. |
| Rule execution        | Executable rules require approved review status and verified page evidence. Conflicts and incomplete coverage yield review.                                                              | Compiler, watcher and validation tests cover malformed, ambiguous and stale input.                           |
| Public URL fetching   | Exact HTTPS authority allowlists, bounded response bodies and timeouts, and redirects refused. Admin import uses the local CLI.                                                          | Source fixtures and bounded-fetch tests exercise rejection and retry paths.                                  |
| Production HTTP       | Explicit static path allowlist, same-origin resource policy, content type protection and CSP. Docker runs as an unprivileged user.                                                       | HTTP tests cover public files, disallowed paths, response headers and API routing.                           |
| Optional sync         | A high-entropy bearer sync key is stored hashed on the server. Inputs are typed and size-limited. Preference revisions prevent stale overwrite. Public container defaults keep sync off. | API and browser tests exercise key authorization, conflict handling and consent.                             |
| Push                  | Provider HTTPS endpoints are allowlisted. Payloads include exam alerts without applicant profile fields. A stable per-subscription claim guards repeated delivery.                       | Synthetic delivery tests cover concurrency, backoff and expired subscriptions.                               |

## Data retained

| Data                                           | Location and deletion                                                                                                                                                                                                                                                                                       |
| ---------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Selected documents, raw OCR and photographs    | Browser session. The selected file remains on the applicant’s device. Confirmed inputs leave memory when the session ends.                                                                                                                                                                                  |
| Saved profile, key and watchlist               | Browser origin storage after explicit save. Profile and watchlist can be cleared through app controls. Clearing browser site data removes this device’s key.                                                                                                                                                |
| Synchronized preferences and push subscription | Optional alert database. The derived eligibility fields are stored only after explicit background consent. Disabling background matching clears the synced profile. Deleting the sync account removes its server preferences, subscriptions and delivery history. Backup retention depends on the operator. |
| Public notices and reviewed rules              | Separate watcher SQLite file, including hashes and publication history.                                                                                                                                                                                                                                     |

### Preflight navigation

Browser history keeps the public exam and post references, notice version and individual check outcomes for report refresh. Browsers may retain this history across restarts. Clear history on a shared device. The URL only contains the exam identifier and screen. Applicant fields, files, personalized messages and checklist ticks are excluded from history. Refreshing restores a labelled summary only when the notice version and post still match. A copied report link cannot recreate results in another tab.

## Release limitations

- Web Push delivery through a real browser provider, external TLS and cloud capacity still require environment-specific verification.
- Public account creation and alerts remain disabled in the default container. Enabling them for an internet-facing instance requires an operator to set enrollment and rate limits, manage volume encryption and backups, and rotate keys if exposed. Sync keys act as account credentials.
- PDF parsing and browser model dependencies remain part of the attack surface. Local Compose and synthetic tests cover the exercised application flows. They provide a limited review of the release.
- Applicant files can carry visual identifiers the OCR masker does not recognize. Its output only supplies suggested fields, and users confirm the result locally. Image and face measurements are estimates.
- The release pins Zod 4.6.6 and Vite 7.3.8. The full lockfile audit still lists three moderate advisories in development-only transitive tooling, esbuild via Drizzle Kit and minimatch via typescript-eslint.

## Vault, preparation and operator boundaries

- The opted-in vault encrypts original bytes and confirmed metadata together and uses a keyed duplicate index. Locked storage still exposes the number and approximate size of encrypted records. A compromised same-origin script can access data while the vault is unlocked. Losing the passphrase or clearing site data makes stored originals inaccessible.
- Raw image and PDF bytes and working copies stay within the browser. The app preserves official PDF and certificate bytes and does not authenticate the signature. The user controls exports, and an exported preparation manifest contains file fingerprints. Browser storage may evict saved data.
- ExamReady keeps its working set in memory. A version check invalidates affected in-session outputs. Exported copies must be rechecked against the governing notice before submission.
- The operator interface is a separate loopback service with a random session password, exact host/origin mutation checks and no route from the main app. Approval stages an audited snapshot and publication rechecks version, evidence and citations. Keep this interface local until a multi-user access model is approved and verified.
