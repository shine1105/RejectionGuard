import type { Database } from 'bun:sqlite';
import { compileCandidates } from '@rejectionguard/rule-compiler/compile';

export const compilationMigration = `
  CREATE TABLE compilation_jobs (
    id INTEGER PRIMARY KEY, document_id TEXT NOT NULL REFERENCES documents(id),
    config_key TEXT NOT NULL, configuration TEXT NOT NULL,
    state TEXT NOT NULL CHECK(state IN ('queued','running','ready','failed')),
    attempts INTEGER NOT NULL DEFAULT 0, next_attempt INTEGER NOT NULL,
    lease_token TEXT, lease_until INTEGER, draft TEXT, error TEXT,
    UNIQUE(document_id, config_key)
  );
  CREATE INDEX compilation_due ON compilation_jobs(config_key, state, next_attempt);
  CREATE TABLE compilation_approvals (
    id INTEGER PRIMARY KEY, job_id INTEGER NOT NULL REFERENCES compilation_jobs(id),
    reviewer TEXT NOT NULL, approved_at TEXT NOT NULL, snapshot TEXT NOT NULL,
    UNIQUE(job_id, snapshot)
  );
  CREATE TABLE compilation_publications (
    approval_id INTEGER PRIMARY KEY REFERENCES compilation_approvals(id),
    notification_id TEXT NOT NULL UNIQUE REFERENCES notifications(id)
  );
`;

type Draft = ReturnType<typeof compileCandidates> & {
  review?: { revision: number; snapshot: unknown };
};
type Job = {
  id: number;
  document_id: string;
  config_key: string;
  configuration: string;
  state: 'queued' | 'running' | 'ready' | 'failed';
  attempts: number;
  next_attempt: number;
  lease_token: string | null;
  lease_until: number | null;
  draft: string | null;
  error: string | null;
};

export type CompilationLease = {
  id: number;
  documentId: string;
  token: string;
};
const maxAttempts = 3;
const retryDelay = 30_000;

export class CompilationJobs {
  constructor(private readonly db: Database) {}

  enqueue(configKey: string, configuration: string, now: number) {
    return this.db
      .query(
        `
      INSERT OR IGNORE INTO compilation_jobs(document_id, config_key, configuration, state, next_attempt)
      SELECT d.id, ?, ?, 'queued', ? FROM documents d
      WHERE d.classification IN ('notice','corrigendum') AND d.extraction_error IS NULL
        AND EXISTS (SELECT 1 FROM json_each(d.pages) WHERE length(trim(json_extract(value,'$.text'))) > 0)
        AND NOT EXISTS (SELECT 1 FROM notifications WHERE source_id=d.id)
    `,
      )
      .run(configKey, configuration, now).changes;
  }

  claim(
    configKey: string,
    now: number,
    leaseMs: number,
    skipReadyDocuments = false,
  ): CompilationLease | undefined {
    const token = crypto.randomUUID();
    let lease: CompilationLease | undefined;
    this.db
      .transaction(() => {
        this.db
          .query(
            `
        UPDATE compilation_jobs SET state='failed', error='Worker lease expired on the final attempt.',
          lease_token=NULL, lease_until=NULL
        WHERE config_key=? AND state='running' AND lease_until<=? AND attempts>=?
      `,
          )
          .run(configKey, now, maxAttempts);
        const row = this.db
          .query<
            { id: number; document_id: string },
            [string, number, string, number, number, number, number]
          >(
            `
        UPDATE compilation_jobs SET state='running', attempts=attempts+1, lease_token=?, lease_until=?
        WHERE id=(
          SELECT id FROM compilation_jobs j WHERE config_key=? AND attempts<?
            AND ((state='queued' AND next_attempt<=?) OR (state='running' AND lease_until<=?))
            AND NOT EXISTS (SELECT 1 FROM notifications WHERE source_id=j.document_id)
            AND (? = 0 OR NOT EXISTS (
              SELECT 1 FROM compilation_jobs ready
              WHERE ready.document_id=j.document_id AND ready.state='ready'
            ))
          ORDER BY next_attempt, id LIMIT 1
        )
        RETURNING id, document_id
      `,
          )
          .get(
            token,
            now + leaseMs,
            configKey,
            maxAttempts,
            now,
            now,
            Number(skipReadyDocuments),
          );
        if (row) lease = { id: row.id, documentId: row.document_id, token };
      })
      .immediate();
    return lease;
  }

  renew(lease: CompilationLease, now: number, leaseMs: number) {
    return Boolean(
      this.db
        .query(
          `
      UPDATE compilation_jobs SET lease_until=?
      WHERE id=? AND state='running' AND lease_token=? AND lease_until>?
    `,
        )
        .run(now + leaseMs, lease.id, lease.token, now).changes,
    );
  }

  complete(lease: CompilationLease, draft: Draft, now: number) {
    return Boolean(
      this.db
        .query(
          `
      UPDATE compilation_jobs SET state='ready', draft=?, error=NULL, lease_token=NULL, lease_until=NULL
      WHERE id=? AND state='running' AND lease_token=? AND lease_until>?
    `,
        )
        .run(JSON.stringify(draft), lease.id, lease.token, now).changes,
    );
  }

  fail(lease: CompilationLease, message: string, now: number) {
    return Boolean(
      this.db
        .query(
          `
      UPDATE compilation_jobs SET state=CASE WHEN attempts>=? THEN 'failed' ELSE 'queued' END,
        next_attempt=? + (? << (attempts-1)), error=?, lease_token=NULL, lease_until=NULL
      WHERE id=? AND state='running' AND lease_token=? AND lease_until>?
    `,
        )
        .run(
          maxAttempts,
          now,
          retryDelay,
          message.slice(0, 350),
          lease.id,
          lease.token,
          now,
        ).changes,
    );
  }

  retry(id: number, now: number) {
    return Boolean(
      this.db
        .query(
          `
      UPDATE compilation_jobs SET state='queued', attempts=0, next_attempt=?, error=NULL
      WHERE id=? AND state='failed'
        AND NOT EXISTS (SELECT 1 FROM notifications WHERE source_id=compilation_jobs.document_id)
    `,
        )
        .run(now, id).changes,
    );
  }

  list() {
    return this.db
      .query<
        Pick<
          Job,
          | 'id'
          | 'document_id'
          | 'state'
          | 'attempts'
          | 'error'
          | 'configuration'
        > & { title: string },
        []
      >(
        `
      SELECT j.id, j.document_id, j.state, j.attempts, j.error, j.configuration, d.title
      FROM compilation_jobs j JOIN documents d ON d.id=j.document_id ORDER BY j.id DESC
    `,
      )
      .all();
  }

  saveReview(id: number, revision: number, snapshot: unknown) {
    return Boolean(
      this.db
        .query(
          `
      UPDATE compilation_jobs
      SET draft=json_set(draft, '$.review', json(?))
      WHERE id=? AND state='ready' AND coalesce(json_extract(draft, '$.review.revision'), 0)=?
        AND NOT EXISTS (SELECT 1 FROM notifications WHERE source_id=compilation_jobs.document_id)
    `,
        )
        .run(JSON.stringify({ revision: revision + 1, snapshot }), id, revision)
        .changes,
    );
  }

  get(id: number) {
    const row = this.db
      .query<Job, [number]>('SELECT * FROM compilation_jobs WHERE id=?')
      .get(id);
    if (!row) return;
    return {
      id: row.id,
      documentId: row.document_id,
      state: row.state,
      attempts: row.attempts,
      configuration: row.configuration,
      error: row.error,
      draft: row.draft ? (JSON.parse(row.draft) as Draft) : undefined,
    };
  }
}
