import { migrateSqlite } from '@rejectionguard/watcher';
import { Database } from 'bun:sqlite';
import { createHash, randomBytes } from 'node:crypto';
import { closeSync, fchmodSync, mkdirSync, openSync } from 'node:fs';
import { dirname } from 'node:path';
import {
  preferencesSchema,
  pushSchema,
  type Preferences,
  type PushTarget,
  type SyncState,
} from '@rejectionguard/alerts';

export const defaultAlertsFile = '.rejectionguard/alerts.sqlite';
const digest = (value: string) =>
  createHash('sha256').update(value).digest('hex');
const defaults: Preferences = {
  watchlist: [],
  deadlines: true,
  corrigenda: true,
  background: { enabled: false },
};

type AccountRow = { revision: number; preferences: string; baseline: string };
type TargetRow = AccountRow & { id: string; target: string };
export type Destination = SyncState & {
  id: string;
  baseline: Record<string, number>;
  target: PushTarget;
};
export class Conflict extends Error {}

export class AlertStore {
  private readonly db: Database;

  constructor(path = defaultAlertsFile) {
    if (path !== ':memory:') {
      mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
      const file = openSync(path, 'a', 0o600);
      try {
        fchmodSync(file, 0o600);
      } finally {
        closeSync(file);
      }
    }
    this.db = new Database(path, { create: true, strict: true });
    this.db.exec(`
      PRAGMA busy_timeout=5000;
      PRAGMA journal_mode=WAL;
      PRAGMA foreign_keys=ON;
    `);
    migrateSqlite(this.db, [
      `
      CREATE TABLE IF NOT EXISTS accounts (
        account TEXT PRIMARY KEY, revision INTEGER NOT NULL, preferences TEXT NOT NULL, baseline TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS subscriptions (
        id TEXT PRIMARY KEY, account TEXT NOT NULL REFERENCES accounts(account) ON DELETE CASCADE, target TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS attempts (
        subscription TEXT NOT NULL REFERENCES subscriptions(id) ON DELETE CASCADE,
        notification TEXT NOT NULL, state TEXT NOT NULL, retry_at INTEGER NOT NULL, tries INTEGER NOT NULL,
        PRIMARY KEY(subscription, notification)
      );
    `,
      'CREATE INDEX IF NOT EXISTS subscriptions_account ON subscriptions(account);',
    ]);
  }

  close() {
    this.db.close();
  }

  create() {
    const key = randomBytes(32).toString('base64url');
    this.db
      .query("INSERT INTO accounts VALUES (?, 0, ?, '{}')")
      .run(digest(key), JSON.stringify(defaults));
    return { key, state: { revision: 0, preferences: defaults } };
  }

  private row(key: string) {
    return this.db
      .query<
        AccountRow,
        [string]
      >('SELECT revision,preferences,baseline FROM accounts WHERE account=?')
      .get(digest(key));
  }

  get(key: string): SyncState | undefined {
    const row = this.row(key);
    return row
      ? {
          revision: row.revision,
          preferences: preferencesSchema.parse(JSON.parse(row.preferences)),
        }
      : undefined;
  }

  update(key: string, state: SyncState, latest: ReadonlyMap<string, number>) {
    let saved: SyncState | undefined;
    this.db
      .transaction(() => {
        const row = this.row(key);
        if (!row) return;
        if (row.revision !== state.revision)
          throw new Conflict('Preferences changed on another device.');
        const before = preferencesSchema.parse(JSON.parse(row.preferences));
        const previous: Record<string, number> = JSON.parse(row.baseline);
        const baseline = Object.fromEntries(
          state.preferences.watchlist.map(({ examId }) => [
            examId,
            before.corrigenda && Object.hasOwn(previous, examId)
              ? previous[examId]
              : (latest.get(examId) ?? 0),
          ]),
        );
        saved = { revision: row.revision + 1, preferences: state.preferences };
        this.db
          .query(
            'UPDATE accounts SET revision=?,preferences=?,baseline=? WHERE account=?',
          )
          .run(
            saved.revision,
            JSON.stringify(saved.preferences),
            JSON.stringify(baseline),
            digest(key),
          );
      })
      .immediate();
    return saved;
  }

  delete(key: string) {
    return (
      this.db.query('DELETE FROM accounts WHERE account=?').run(digest(key))
        .changes > 0
    );
  }

  subscribe(key: string, target: PushTarget) {
    const id = digest(target.endpoint);
    const account = digest(key);
    this.db
      .transaction(() => {
        if (!this.row(key)) throw new Error('Unknown account');
        const existing = this.db
          .query<
            { account: string },
            [string]
          >('SELECT account FROM subscriptions WHERE id=?')
          .get(id);
        if (existing && existing.account !== account)
          throw new Conflict(
            'This browser subscription belongs to another sync key.',
          );
        if (!existing) {
          const count = this.db
            .query<
              { count: number },
              [string]
            >('SELECT COUNT(*) AS count FROM subscriptions WHERE account=?')
            .get(account);
          if (count && count.count >= 10)
            throw new Conflict(
              'This sync key already has ten browser subscriptions.',
            );
        }
        this.db
          .query(
            `INSERT INTO subscriptions VALUES (?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET target=excluded.target`,
          )
          .run(id, account, JSON.stringify(target));
      })
      .immediate();
  }

  unsubscribe(key: string, endpoint: string) {
    this.db
      .query('DELETE FROM subscriptions WHERE id=? AND account=?')
      .run(digest(endpoint), digest(key));
  }

  destinations(): Destination[] {
    return this.db
      .query<TargetRow, []>(
        `SELECT s.id,s.target,a.revision,a.preferences,a.baseline
      FROM subscriptions s JOIN accounts a ON a.account=s.account ORDER BY s.id`,
      )
      .all()
      .map((row) => ({
        id: row.id,
        revision: row.revision,
        target: pushSchema.parse(JSON.parse(row.target)),
        preferences: preferencesSchema.parse(JSON.parse(row.preferences)),
        baseline: JSON.parse(row.baseline),
      }));
  }

  claim(destination: Destination, notification: string, now: number) {
    const change = this.db
      .query(
        `INSERT INTO attempts SELECT id, ?, 'claimed', 0, 1
      FROM subscriptions s WHERE s.id=? AND EXISTS (SELECT 1 FROM accounts a WHERE a.account=s.account AND a.revision=?)
      ON CONFLICT(subscription,notification) DO UPDATE SET state='claimed', tries=attempts.tries+1
      WHERE attempts.state='retry' AND attempts.retry_at <= ? AND attempts.tries < 3`,
      )
      .run(notification, destination.id, destination.revision, now);
    return change.changes > 0;
  }

  finish(
    id: string,
    notification: string,
    outcome: 'sent' | 'failed' | 'retry',
    retryAt = 0,
  ) {
    this.db
      .query(
        "UPDATE attempts SET state=?, retry_at=? WHERE subscription=? AND notification=? AND state='claimed'",
      )
      .run(outcome, retryAt, id, notification);
  }

  removeExpired(id: string) {
    this.db.query('DELETE FROM subscriptions WHERE id=?').run(id);
  }
}
