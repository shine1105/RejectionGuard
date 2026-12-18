# RejectionGuard

RejectionGuard compares applicant details with reviewed government examination requirements and explains each result with page-level evidence. The archived preflight runs locally and starts with a blank applicant form.

## Quick start

Install Bun 1.2.18 and Node.js 24, then run:

```sh
bun install --frozen-lockfile
bun run dev:web
```

Open [RejectionGuard](http://localhost:5173) and choose **View examination**, select the post, and choose **Start preflight**. The browser workflow includes an examination catalog, evidence, preflight, identity comparison and PDF report. Document OCR, image measurements and name matching run in the browser. [Demo instructions](docs/DEMO.md) · [Browser processing](docs/BROWSER_PROCESSING.md)

## Public notices and optional alerts

Start the local API with `bun apps/api/src/index.ts`. Use `bun run watch:poll` for a manual discovery pass or `bun run watch:serve` for recurring IBPS and UPSC polling. The local administrative CLI supports import, review and versioned publication. **Eligibility and alerts** provides a browser-local profile and watchlist. Sync and push require separate setup. [Watcher](docs/WATCHER.md) · [Alerts](docs/ALERTS.md) · [API](docs/API.md)

## Verify and package

```sh
bun run db:migrate
bun run typecheck
bun run lint
bun run format:check
bun run build
bun run benchmark:smoke
```

Use `deploy/compose.yml` for the production app. [Deployment and migrations](docs/DEPLOYMENT.md)

## Release references

- [Technical walkthrough and real applicant input checklist](docs/IMPLEMENTATION.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Security and privacy review](docs/SECURITY_PRIVACY.md)
- [Compiler](docs/COMPILER.md) and [benchmark dataset](docs/DATASETS.md)
- [Deterministic validation](docs/VALIDATION.md)
- [Evidence pack](evidence/README.md)
