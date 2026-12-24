# Cloudflare Pages and D1

Build from the repository root with Node 24 and Bun. The browser uses same-origin requests. Pages serves the static assets and routes only /api, /api/\* and /health to a bundled Hono Worker. The DB binding supplies a read-only catalog API. Keep watcher credentials, AI keys, source PDFs, review records and applicant files off Cloudflare. Do not point the Pages output directory at the repository root.

Pages serves the SPA for exam, calendar and verification paths through its default index fallback. Keep the build free of a top-level 404.html and explicit index.html rewrites that redirect deep links to the home page. Keep the API and health routes under the Worker. Report refresh restores only a version-matched summary from browser history.

## Local demonstration

Use a shell without Cloudflare credentials. The all-zero database ID is for local testing. Use an empty local .dev.vars file if your checkout contains a private .env and Wrangler would otherwise load it. Never copy the laptop .env into a Worker configuration.

```sh
bun install --frozen-lockfile
bun run pages:build
bun run demo:seed
file=$(WATCHER_DB_PATH=.rejectionguard/demo-watcher.sqlite bun run d1:export) &&
  npx wrangler@4.177.0 d1 execute DB --local --file="$file"
npx wrangler@4.177.0 pages dev --ip 127.0.0.1 --port 8788
```

Open http://127.0.0.1:8788 and /api/v1/exams. Expect the synthetic examination. Verify /api/v1/alerts/config reports syncEnabled false. The calendar uses approved published date rules. Older empty exports fall back to the published catalog in the browser. The health endpoint checks Worker liveness. Check /api/v1/exams to verify D1 availability.

## Publishing after separate authorization

1. Select the free plan and confirm [D1 limits](https://developers.cloudflare.com/d1/platform/limits/) and [pricing](https://developers.cloudflare.com/d1/platform/pricing/). Stop if asked to enable billing. Create a D1 database and a direct-upload Pages project in the same account. Copy wrangler.toml to ignored wrangler.production.toml and set the actual project name, database name and database ID. Keep binding DB.
2. On the laptop, complete semantic review and publish into a dedicated local watcher database containing only approved public material. Review all versions and source metadata. Exports replace the whole public catalog, including past versions and changes for included exams. Keep demo and real databases separate. An empty catalog or an unverified or unapproved rule aborts export.
3. Run `WATCHER_DB_PATH=/path/to/published.sqlite bun run d1:export`. Keep the printed file outside the web bundle. Check it first with the local command above using the new file. Each export has a unique release ID. Use a fresh export for a retry.
4. After explicit remote approval, use `npx wrangler@4.177.0 d1 execute DB --config wrangler.production.toml --remote --file="$file"` with file set to the approved export. Check the account and destination before confirming. The final statement switches the active release only when all expected chunks exist. No API writes are enabled.
5. For first deployment or code changes run `bun run pages:build` then `npx wrangler@4.177.0 pages deploy apps/web/dist --config wrangler.production.toml` after deployment approval. A plain web build removes the Worker. Verify the production DB binding, CSP, home page, exams, posts, changes and source links. Keep preview environments separate from production. Subsequent data-only updates need only a reviewed export and approved import.

## Recovery and storage

Record the current ID with `SELECT release FROM rg_active WHERE id=1` before each update. For rollback, verify the previous release is complete, then restore it by updating the single rg_active row to that ID. Inactive releases consume storage. Retain a known-good rollback release and a local backup before removing obsolete releases with separate approval. Never delete the active release. A complete export duplicates some content across resources. Monitor D1 storage and row reads as the catalog grows.

## Catalog pages

The browser compares locally saved profile fields against the published posts. Results concern profile criteria only. Service years stay on the device. The calendar groups published dates and flags tentative dates. The ICS download includes available date rules in India time. No date is inferred from the notice title. The timeline uses the latest publication date for the 14-day revision badge. Old exam IDs resolve to exam slugs.

The verification page counts verified quotations and approval flags in the current published snapshots, excluding synthetic demonstrations. To include benchmark evidence, place the extraction benchmark CLI JSON output in `evidence/benchmarks/*.json` before building. Only the split (development or held-out) and valid precision, recall and fieldAccuracy ratios enter the build. Without valid files the page shows “Not yet measured”.
