# Eligibility and alerts

Open **Eligibility and alerts** in the app. Save a profile to compare age and qualification checks from the current catalog. The local profile and watchlist are stored in the browser. The bundled archived exam remains available without the API. Run the watcher and publish reviewed snapshots to add live exams.

## Optional sync and Web Push

1. For a private local test, set `ALERTS_SYNC_ENABLED=true` in the ignored root `.env` and restart with `bun run dev`. The default keeps sync off. The web dev server forwards `/api` to `127.0.0.1:3000`.
2. Create a sync key in **Sync and notifications**. Choose **Sync watchlist and settings** to copy the selected exams and preferences to the server. To connect another device, enter the key there. Choose **Load synced settings** on a connected device to pull changes. Anyone with the key controls that account and can read its synchronized settings.
3. To use Web Push, run `bun run alerts:keys` locally and put the generated keys in the root `.env`. Set `VAPID_SUBJECT` to a contact URI such as `mailto:ops@example.test`. Keep the private key in that environment file. Use localhost or HTTPS for browser push.
4. Choose **Enable Web Push** and grant permission in the browser. Run `bun run alerts:serve` for delivery every five minutes, or `bun run alerts:deliver` for one pass. Run the watcher separately to discover official changes.

Only **Enable background matching** uploads the four saved profile fields used by the matcher. Names, applicant documents, OCR output, and signatures stay in the browser. Disabling background matching removes the synced profile. Deleting a sync account removes its server preferences, subscriptions, and delivery history. Clearing the local profile only clears this browser’s copy.

The server uses a separate SQLite file at `.rejectionguard/alerts.sqlite`. Override it with `ALERTS_DB_PATH`. The normal watcher database stays at `WATCHER_DB_PATH`. Browser delivery uses the Web Push library and the browser’s push service. [Web Push library](https://github.com/web-push-libs/web-push)

## When alerts are sent

- A deadline reminder requires a watched exam and an approved, unambiguous deadline within 24 hours.
- A corrigendum alert requires a reviewed amendment published after the exam was saved to the synced watchlist.
- Background matching looks for passing age and qualification checks and an open approved application window. A possible match still requires reviewing the full notice.

The dispatcher stores a stable event key per subscription before contacting the push service. A repeat dispatch skips claimed events. An HTTP 429 response can be retried after 15 minutes, up to three attempts total. An HTTP 404 or 410 removes the expired subscription. An ambiguous failure is recorded as failed so it cannot trigger a duplicate. This gives at-most-once delivery attempts for ambiguous responses and allows a reminder to be missed if the dispatcher stops after claiming it.
