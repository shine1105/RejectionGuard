# API

## GET /health

Returns HTTP 200 and `{"status":"ok"}` when the API process can serve requests.

## Alert sync and subscription API

`/api/v1/alerts/config` returns `syncEnabled` and the configured VAPID `publicKey` or `null`. Only `ALERTS_SYNC_ENABLED=true` enables sync. When disabled, all other alert routes return HTTP 403. Post an empty JSON object to `/api/v1/alerts/account` to create a private account. The response returns its sync key and revision-zero preferences.

Use `Authorization: Bearer <sync-key>` for the remaining operations:

| Method | Path                         | Behavior                                                                     |
| ------ | ---------------------------- | ---------------------------------------------------------------------------- |
| GET    | `/api/v1/alerts/preferences` | Read current preferences and revision.                                       |
| PUT    | `/api/v1/alerts/preferences` | Replace explicitly synchronized preferences using the current revision.      |
| POST   | `/api/v1/alerts/subscribe`   | Register a browser Web Push subscription.                                    |
| DELETE | `/api/v1/alerts/subscribe`   | Remove a subscription by JSON endpoint.                                      |
| DELETE | `/api/v1/alerts/account`     | Delete the sync account and cascade to its subscriptions and delivery state. |

Preference updates use `{ revision, preferences: { watchlist, deadlines, corrigenda, background } }`. Each watchlist entry has an `examId` and optional `postCode`. Background matching uses `{ enabled: false }` or `{ enabled: true, profile }` with the explicitly consented profile fields. A stale revision returns HTTP 409. Invalid or unsupported subscription requests return HTTP 400. [Alerts workflow](./ALERTS.md)
