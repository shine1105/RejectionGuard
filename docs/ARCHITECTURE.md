# Architecture

RejectionGuard uses Bun workspaces, a Hono API, a React/Vite browser app, and public-notice tooling. Browser preflight uses the same strict rule schemas and deterministic engine as background eligibility checks. The production app serves the web bundle and versioned API on one origin.

```mermaid
flowchart LR
  Browser["Applicant browser"]
  OCR["Local OCR, document and image checks"]
  Preflight["Confirmed fields and deterministic preflight"]
  API["Same-origin Hono API"]
  Sources["Official IBPS and UPSC sites"]
  Watcher["Watcher and offline compiler"]
  Review["Operator review and publication"]
  Notices[("Public notice SQLite")]
  Alerts[("Optional alert SQLite")]
  Push["Web Push dispatcher"]

  Browser --> OCR --> Preflight --> Browser
  Browser -->|"Public catalog and calendar"| API
  Browser -->|"Explicit sync or background consent"| API
  Sources --> Watcher --> Notices
  Review --> Notices
  Notices --> API
  API --> Alerts
  Notices --> Push
  Alerts --> Push
  Push -->|"Reviewed changes and reminders"| Browser
```

## Boundaries

- Browser workers receive applicant PDF and image bytes locally. The application masks sensitive OCR identifiers, asks for confirmation, and limits reporting to check outcomes and official citations.
- The watcher stores public PDFs by hash and keeps discovered dates pending. Operators review rule meaning, verify page quotations, and explicitly publish a version. Corrigenda preserve version history.
- The optional alert store retains synchronized watchlists and browser push subscriptions. Explicit background consent adds only the small typed profile. On-device matching stays the default.
- The API, watcher, and dispatcher share local SQLite files on a single persistent mount. Separate databases isolate public source data and optional personal fields. The PostgreSQL connection remains a standalone integration check.
- The watcher and push dispatcher are independent processes. The archived browser demo can run without either service.

[Deployment guide](./DEPLOYMENT.md) · [Security and privacy review](./SECURITY_PRIVACY.md)

## Reviewed publication and alerts

```mermaid
sequenceDiagram
  participant S as Official source
  participant W as Watcher
  participant O as Operator
  participant D as SQLite
  participant A as Alert dispatcher
  W->>S: Discover and download public notice
  W->>D: Store PDF hash, page text, pending dates
  O->>D: Publish reviewed rules against current version
  D-->>O: Verified page evidence, new version and rule diff
  A->>D: Read published version and opted-in settings
  A->>D: Claim stable delivery key
```
