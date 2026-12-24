import { pilot, isPilotEvidence } from './pilot';
import { CompilationJobs, compilationMigration } from './compilation-jobs';
import { migrateSqlite } from './migrations';
import { Database } from 'bun:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { z } from 'zod';
import {
  containsQuote,
  sha256,
  type Page,
} from '@rejectionguard/rule-compiler/compile';
import {
  notificationSchema,
  postSchema,
  ruleSchema,
  type Notification,
} from '@rejectionguard/rule-schema';
import { diffRules, type RuleChange } from './changes';
import {
  discoverySchema,
  eventSchema,
  officialUrl,
  type Authority,
  type CalendarEvent,
  type Discovery,
} from './model';

const pageSchema = z.array(
  z.strictObject({
    page: z.int().positive(),
    text: z.string(),
    method: z.enum(['text', 'ocr']),
    sections: z.array(z.string()),
  }),
);
const snapshotSchema = z.strictObject({
  documentId: z.string().min(1),
  baseVersion: z.int().nonnegative(),
  publicationDate: z.iso.date().optional(),
  posts: z.array(postSchema),
  rules: z.array(ruleSchema).min(1),
});
type Row = {
  id: string;
  hash: string;
  authority: Authority;
  url: string;
  classification: Discovery['classification'];
  exam_key: string | null;
  published: string | null;
  discovered: string;
  title: string;
  replaces: string | null;
  parent: string | null;
  parent_manual: number;
  pages: string;
  events: string;
  extraction_error: string | null;
};

function metadata(row: Row) {
  const { pages, events, ...details } = row;
  return {
    ...details,
    pageCount: (JSON.parse(pages) as Page[]).length,
    eventCount: (JSON.parse(events) as CalendarEvent[]).length,
  };
}

export interface Health {
  authority: Authority;
  lastAttempt: string;
  lastSuccess: string | null;
  status: 'ok' | 'partial' | 'error';
  discovered: number;
  inserted: number;
  errors: string[];
}

export const defaultStateFile = '.rejectionguard/watcher.sqlite';

export class WatcherStore {
  private readonly db: Database;
  readonly compilation: CompilationJobs;

  constructor(path = defaultStateFile) {
    if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
    this.db = new Database(path, { create: true, strict: true });
    this.db.exec(`
      PRAGMA busy_timeout = 5000;
      PRAGMA journal_mode = WAL;
      PRAGMA foreign_keys = ON;
    `);
    migrateSqlite(this.db, [
      `
      CREATE TABLE IF NOT EXISTS pdfs (hash TEXT PRIMARY KEY, bytes BLOB NOT NULL);
      CREATE TABLE IF NOT EXISTS documents (
        id TEXT PRIMARY KEY, hash TEXT NOT NULL REFERENCES pdfs(hash), authority TEXT NOT NULL,
        url TEXT NOT NULL, title TEXT NOT NULL, classification TEXT NOT NULL, exam_key TEXT,
        published TEXT, discovered TEXT NOT NULL, replaces TEXT REFERENCES documents(id),
        parent TEXT REFERENCES documents(id), parent_manual INTEGER NOT NULL DEFAULT 0, pages TEXT NOT NULL, events TEXT NOT NULL, extraction_error TEXT,
        UNIQUE(authority, hash)
      );
      CREATE TABLE IF NOT EXISTS observed_urls (
        authority TEXT NOT NULL, url TEXT NOT NULL, id TEXT NOT NULL REFERENCES documents(id),
        PRIMARY KEY(authority, url)
      );
      CREATE INDEX IF NOT EXISTS documents_exam ON documents(authority, exam_key, classification);
      CREATE TABLE IF NOT EXISTS source_health (authority TEXT PRIMARY KEY, data TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS notifications (
        id TEXT PRIMARY KEY, exam TEXT NOT NULL, version INTEGER NOT NULL, source_id TEXT NOT NULL REFERENCES documents(id),
        data TEXT NOT NULL, changes TEXT NOT NULL, UNIQUE(exam, version)
      );
      CREATE TABLE IF NOT EXISTS poll_leases (authority TEXT PRIMARY KEY, expiration INTEGER NOT NULL, token TEXT NOT NULL);
    `,
      'CREATE INDEX IF NOT EXISTS notifications_source ON notifications(source_id);',
      compilationMigration,
    ]);
    this.compilation = new CompilationJobs(this.db);
  }

  close() {
    this.db.close();
  }

  claim(authority: Authority, now: number, leaseMs: number) {
    const token = crypto.randomUUID();
    const result = this.db
      .query(
        `INSERT INTO poll_leases VALUES (?, ?, ?)
      ON CONFLICT(authority) DO UPDATE SET expiration = excluded.expiration, token = excluded.token
      WHERE expiration <= ?`,
      )
      .run(authority, now + leaseMs, token, now);
    return result.changes ? token : undefined;
  }

  release(authority: Authority, token: string) {
    this.db
      .query('DELETE FROM poll_leases WHERE authority = ? AND token = ?')
      .run(authority, token);
  }

  private atomic<T>(operation: () => T): T {
    let result!: T;
    this.db
      .transaction(() => {
        result = operation();
      })
      .immediate();
    return result;
  }

  private row(id: string) {
    return this.db
      .query<Row, [string]>('SELECT * FROM documents WHERE id = ?')
      .get(id);
  }

  private root(row: Row): string {
    if (row.replaces) {
      const previous = this.row(row.replaces);
      if (
        previous &&
        previous.classification === row.classification &&
        previous.exam_key === row.exam_key
      )
        return this.root(previous);
    }
    return row.id;
  }

  private linkPending(authority: Authority, examKey: string) {
    const notices = this.db
      .query<
        Row,
        [Authority, string]
      >(`SELECT * FROM documents WHERE authority=? AND exam_key=? AND classification='notice'`)
      .all(authority, examKey);
    const roots = new Set(notices.map((notice) => this.root(notice)));
    if (roots.size !== 1) {
      this.db
        .query(
          `UPDATE documents SET parent=NULL WHERE authority=? AND exam_key=? AND classification='corrigendum'
        AND parent_manual=0 AND NOT EXISTS (SELECT 1 FROM notifications WHERE source_id=documents.id)`,
        )
        .run(authority, examKey);
      return;
    }
    const [root] = roots;
    const notice = this.row(root)!;
    const updates = this.db
      .query<
        Row,
        [Authority, string]
      >(`SELECT * FROM documents WHERE authority=? AND exam_key=? AND classification='corrigendum' AND parent IS NULL`)
      .all(authority, examKey);
    for (const update of updates) {
      if (
        notice.published &&
        update.published &&
        update.published < notice.published
      )
        continue;
      this.db
        .query('UPDATE documents SET parent=? WHERE id=?')
        .run(root, update.id);
    }
  }

  ingest(
    raw: Discovery,
    bytes: Uint8Array,
    pages: Page[],
    events: CalendarEvent[],
    now: string,
    error?: string,
  ) {
    const discovery = discoverySchema.parse(raw);
    if (
      bytes.length > 25 * 1024 * 1024 ||
      new TextDecoder().decode(bytes.subarray(0, 5)) !== '%PDF-'
    )
      throw new Error('Expected a PDF up to 25 MiB.');
    const hash = sha256(bytes);
    const id = `${discovery.authority.toLowerCase()}-${hash}`;
    const url =
      discovery.authority === 'UPSC' &&
      id === pilot.gazette &&
      discovery.sourceUrl === pilot.gazetteUrl &&
      discovery.examKey === pilot.key &&
      discovery.classification === 'other'
        ? pilot.gazetteUrl
        : officialUrl(discovery.authority, discovery.sourceUrl, true).href;
    const parsed = pageSchema.parse(pages);
    const calendar = z.array(eventSchema).parse(events);
    return this.atomic(() => {
      const existing = this.row(id);
      if (!existing) {
        const previous = this.db
          .query<
            { id: string },
            [Authority, string]
          >('SELECT id FROM observed_urls WHERE authority=? AND url=?')
          .get(discovery.authority, url);
        this.db
          .query('INSERT OR IGNORE INTO pdfs VALUES (?, ?)')
          .run(hash, bytes);
        this.db
          .query(
            'INSERT INTO documents VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
          )
          .run(
            id,
            hash,
            discovery.authority,
            url,
            discovery.title,
            discovery.classification,
            discovery.examKey ?? null,
            discovery.publicationDate ?? null,
            now,
            previous?.id ?? null,
            null,
            0,
            JSON.stringify(parsed),
            JSON.stringify(calendar),
            error ?? null,
          );
        if (discovery.examKey)
          this.linkPending(discovery.authority, discovery.examKey);
      } else if (existing.extraction_error && !error && pages.length) {
        this.db
          .query(
            'UPDATE documents SET pages=?, events=?, extraction_error=NULL WHERE id=?',
          )
          .run(JSON.stringify(parsed), JSON.stringify(calendar), id);
      }
      this.db
        .query(
          `INSERT INTO observed_urls VALUES (?, ?, ?) ON CONFLICT(authority,url) DO UPDATE SET id=excluded.id`,
        )
        .run(discovery.authority, url, id);
      return { id, inserted: !existing };
    });
  }

  hasExtracted(authority: Authority, hash: string) {
    const row = this.db
      .query<
        { extraction_error: string | null },
        [Authority, string]
      >('SELECT extraction_error FROM documents WHERE authority=? AND hash=?')
      .get(authority, hash);
    return Boolean(row && row.extraction_error === null);
  }

  setHealth(health: Health) {
    this.db
      .query(
        `INSERT INTO source_health VALUES (?, ?) ON CONFLICT(authority) DO UPDATE SET data=excluded.data`,
      )
      .run(health.authority, JSON.stringify(health));
  }

  health(authority: Authority): Health | undefined {
    const row = this.db
      .query<
        { data: string },
        [Authority]
      >('SELECT data FROM source_health WHERE authority=?')
      .get(authority);
    return row ? (JSON.parse(row.data) as Health) : undefined;
  }

  knownUrls(authority: Authority) {
    return new Set(
      this.db
        .query<{ url: string }, [Authority]>(
          'SELECT url FROM observed_urls WHERE authority=?',
        )
        .all(authority)
        .map(({ url }) => url),
    );
  }

  documentSource(id: string) {
    const row = this.row(id);
    if (!row) return;
    return {
      id: row.id,
      authority: row.authority,
      sourceUrl: row.url,
      title: row.title,
      pdfHash: row.hash,
      classification: row.classification,
      publicationDate: row.published,
    };
  }

  show(id: string) {
    const row = this.row(id);
    return row
      ? {
          ...metadata(row),
          pages: pageSchema.parse(JSON.parse(row.pages)),
          events: z.array(eventSchema).parse(JSON.parse(row.events)),
        }
      : undefined;
  }

  listDocuments() {
    return this.db
      .query<
        Row,
        []
      >('SELECT * FROM documents ORDER BY COALESCE(published, discovered) DESC, id')
      .all()
      .map(metadata);
  }

  link(id: string, baseId: string) {
    return this.atomic(() => {
      const amendment = this.row(id);
      const base = this.row(baseId);
      if (
        !amendment ||
        !base ||
        amendment.classification !== 'corrigendum' ||
        base.classification !== 'notice' ||
        base.authority !== amendment.authority ||
        (base.published &&
          amendment.published &&
          amendment.published < base.published)
      )
        throw new Error(
          'Choose a corrigendum and a preceding notice from the same authority.',
        );
      const root = this.root(base);
      const published = this.db
        .query('SELECT 1 FROM notifications WHERE source_id=?')
        .get(id);
      if (
        amendment.parent &&
        amendment.parent !== root &&
        (amendment.parent_manual || published)
      )
        throw new Error(
          'The corrigendum is already associated with a different notice.',
        );
      this.db
        .query('UPDATE documents SET parent=?, parent_manual=1 WHERE id=?')
        .run(root, id);
      return root;
    });
  }

  publish(raw: unknown): Notification {
    return this.atomic(() => this.publishSnapshot(this.prepareSnapshot(raw)));
  }

  private prepareSnapshot(raw: unknown) {
    const snapshot = snapshotSchema.parse(raw);
    const doc = this.row(snapshot.documentId);
    const seed =
      doc?.classification === 'notice'
        ? doc
        : doc?.parent
          ? this.row(doc.parent)
          : null;
    if (!doc || !seed || seed.classification !== 'notice')
      throw new Error('Publish a notice or an associated corrigendum.');
    const exam = this.root(seed);
    const base = this.row(exam)!;
    if (
      this.db
        .query('SELECT 1 FROM notifications WHERE exam=? AND source_id=?')
        .get(exam, doc.id)
    )
      throw new Error(
        'This source document already produced a published version.',
      );
    const current = this.latest(exam);
    if ((current?.version ?? 0) !== snapshot.baseVersion)
      throw new Error(
        'The base version has changed. Review against the latest snapshot.',
      );
    if (!current && doc.classification === 'corrigendum')
      throw new Error('Publish the base notice before its corrigendum.');
    const publicationDate = doc.published ?? snapshot.publicationDate;
    if (
      !publicationDate ||
      (doc.published &&
        snapshot.publicationDate &&
        doc.published !== snapshot.publicationDate) ||
      (current && publicationDate < current.publicationDate)
    )
      throw new Error(
        'Supply a publication date consistent with the notice and current version.',
      );
    const postCodes = new Set(snapshot.posts.map((post) => post.code));
    if (
      postCodes.size !== snapshot.posts.length ||
      new Set(snapshot.rules.map((rule) => rule.id)).size !==
        snapshot.rules.length
    )
      throw new Error('Post codes and rule IDs must be unique.');
    const sources = new Map<string, Page[]>();
    let updatedEvidence = false;
    for (const rule of snapshot.rules) {
      if (
        !rule.verified ||
        rule.reviewStatus !== 'approved' ||
        (rule.postCode && !postCodes.has(rule.postCode))
      )
        throw new Error(
          'Publication requires approved rules with verified evidence and valid post codes.',
        );
      const sourceId = rule.evidence.sourceDocumentId;
      if (!sources.has(sourceId)) {
        const source = this.row(sourceId);
        const applicable =
          source &&
          (source.classification === 'notice'
            ? this.root(source) === exam
            : source.parent === exam);
        if (
          !source ||
          (!isPilotEvidence(base, source) &&
            (!applicable ||
              (sourceId !== doc.id &&
                !current?.rules.some(
                  (entry) => entry.evidence.sourceDocumentId === sourceId,
                ))))
        )
          throw new Error(
            'Evidence must come from the publication document or the previously published snapshot.',
          );
        sources.set(sourceId, pageSchema.parse(JSON.parse(source.pages)));
      }
      if (
        !containsQuote(
          sources
            .get(sourceId)
            ?.find(({ page }) => page === rule.evidence.page),
          rule.evidence.quote,
        )
      )
        throw new Error(
          'An approved quotation could not be verified on its cited page.',
        );
      if (sourceId === doc.id) updatedEvidence = true;
    }
    if (!updatedEvidence)
      throw new Error(
        'Include approved evidence from the publication document.',
      );
    const version = (current?.version ?? 0) + 1;
    const next = notificationSchema.parse({
      id: `${exam}-v${version}`,
      authority: doc.authority,
      title: base.title,
      examinationCode: base.exam_key ?? exam,
      year: Number(
        base.exam_key?.match(/(?:19|20)\d{2}$/u)?.[0] ??
          (base.published ?? publicationDate).slice(0, 4),
      ),
      sourceUrl: doc.url,
      pdfHash: doc.hash,
      publicationDate,
      posts: snapshot.posts,
      rules: snapshot.rules,
      version,
      supersededNotificationId: current?.id,
      amendmentIds: [
        ...new Set([
          ...(current?.amendmentIds ?? []),
          ...(doc.classification === 'corrigendum' ? [doc.id] : []),
        ]),
      ],
    });
    const changes = diffRules(current?.rules ?? [], next.rules);
    return { exam, documentId: doc.id, next, changes };
  }

  private publishSnapshot({
    exam,
    documentId,
    next,
    changes,
  }: ReturnType<WatcherStore['prepareSnapshot']>) {
    this.db
      .query('INSERT INTO notifications VALUES (?, ?, ?, ?, ?, ?)')
      .run(
        next.id,
        exam,
        next.version,
        documentId,
        JSON.stringify(next),
        JSON.stringify(changes),
      );
    return next;
  }

  compilationReview(jobId: number) {
    const job = this.compilation.get(jobId);
    const document = job && this.show(job.documentId);
    const row = document && this.row(document.id);
    if (!job || !document || !row) return;
    const exam = row.classification === 'notice' ? this.root(row) : row.parent;
    const base = exam ? this.latest(exam) : undefined;
    const published = this.db
      .query<
        { id: string },
        [string]
      >('SELECT id FROM notifications WHERE source_id=?')
      .get(row.id);
    const approvals = this.db
      .query<
        {
          id: number;
          reviewer: string;
          approved_at: string;
          snapshot: string;
          notification_id: string | null;
        },
        [number]
      >(
        `
      SELECT a.id, a.reviewer, a.approved_at, a.snapshot, p.notification_id
      FROM compilation_approvals a LEFT JOIN compilation_publications p ON p.approval_id=a.id
      WHERE a.job_id=? ORDER BY a.id DESC
    `,
      )
      .all(jobId);
    const savedSnapshot = job.draft?.review
      ? snapshotSchema.parse(job.draft.review.snapshot)
      : undefined;
    return {
      job,
      document,
      base,
      published: published?.id,
      approvals,
      savedSnapshot,
    };
  }

  private compilationSnapshot(jobId: number, raw: unknown) {
    const job = this.compilation.get(jobId);
    const snapshot = snapshotSchema.parse(raw);
    if (job?.state !== 'ready' || snapshot.documentId !== job.documentId)
      throw new Error('Choose a completed draft for the publication document.');
    return snapshot;
  }

  previewCompilation(jobId: number, raw: unknown) {
    const snapshot = this.compilationSnapshot(jobId, raw);
    const base = this.compilationReview(jobId)?.base;
    const changes = diffRules(base?.rules ?? [], snapshot.rules);
    const blockers: string[] = [];
    const unapproved = snapshot.rules.filter(
      (rule) => rule.reviewStatus !== 'approved',
    );
    const unverified = snapshot.rules.filter((rule) => !rule.verified);
    const postCodes = new Set(snapshot.posts.map((post) => post.code));
    const invalidPosts = new Set(
      snapshot.rules.flatMap((rule) =>
        rule.postCode && !postCodes.has(rule.postCode) ? [rule.postCode] : [],
      ),
    );
    if (unapproved.length)
      blockers.push(unapproved.length + ' rules still need semantic approval.');
    if (unverified.length)
      blockers.push(
        'Quotations need verification on PDF pages ' +
          [...new Set(unverified.map((rule) => rule.evidence.page))].join(
            ', ',
          ) +
          '.',
      );
    if (invalidPosts.size)
      blockers.push(
        'Define these referenced post codes: ' +
          [...invalidPosts].join(', ') +
          '.',
      );
    if (!blockers.length) {
      try {
        this.prepareSnapshot(snapshot);
      } catch (error) {
        if (!(error instanceof Error)) throw error;
        blockers.push(error.message);
      }
    }
    return { snapshot, changes, blockers };
  }

  saveCompilationPreview(jobId: number, raw: unknown, revision: number) {
    return this.atomic(() => {
      const preview = this.previewCompilation(jobId, raw);
      if (!this.compilation.saveReview(jobId, revision, preview.snapshot))
        throw new Error(
          'This draft changed in another tab or was published. Open the latest draft before saving again.',
        );
      return { ...preview, revision: revision + 1 };
    });
  }

  approveCompilation(
    jobId: number,
    raw: unknown,
    reviewer: string,
    now: string,
    revision?: number,
  ) {
    return this.atomic(() => {
      const snapshot = this.compilationSnapshot(jobId, raw);
      if (
        revision !== undefined &&
        this.compilation.get(jobId)?.draft?.review?.revision !== revision
      )
        throw new Error(
          'This draft changed after preview. Preview the latest saved draft before approving.',
        );
      this.prepareSnapshot(snapshot);
      const name = z.string().trim().min(1).max(100).parse(reviewer);
      const approvedAt = z.iso.datetime().parse(now);
      const encoded = JSON.stringify(snapshot);
      this.db
        .query(
          `
        INSERT OR IGNORE INTO compilation_approvals(job_id,reviewer,approved_at,snapshot) VALUES (?,?,?,?)
      `,
        )
        .run(jobId, name, approvedAt, encoded);
      return this.db
        .query<
          { id: number },
          [number, string]
        >('SELECT id FROM compilation_approvals WHERE job_id=? AND snapshot=?')
        .get(jobId, encoded)!.id;
    });
  }

  publishCompilation(jobId: number, approvalId: number) {
    return this.atomic(() => {
      const approval = this.db
        .query<
          { snapshot: string; notification_id: string | null },
          [number, number]
        >(
          `
        SELECT a.snapshot, p.notification_id FROM compilation_approvals a
        LEFT JOIN compilation_publications p ON p.approval_id=a.id WHERE a.id=? AND a.job_id=?
      `,
        )
        .get(approvalId, jobId);
      if (!approval)
        throw new Error('Select a recorded approval for this draft.');
      if (approval.notification_id) {
        const row = this.db
          .query<
            { data: string },
            [string]
          >('SELECT data FROM notifications WHERE id=?')
          .get(approval.notification_id);
        return notificationSchema.parse(JSON.parse(row!.data));
      }
      const notification = this.publishSnapshot(
        this.prepareSnapshot(JSON.parse(approval.snapshot)),
      );
      this.db
        .query('INSERT INTO compilation_publications VALUES (?, ?)')
        .run(approvalId, notification.id);
      return notification;
    });
  }

  latest(exam: string): Notification | undefined {
    const row = this.db
      .query<
        { data: string },
        [string]
      >('SELECT data FROM notifications WHERE exam=? ORDER BY version DESC LIMIT 1')
      .get(exam);
    return row ? notificationSchema.parse(JSON.parse(row.data)) : undefined;
  }

  exams() {
    return this.db
      .query<{ exam: string; data: string }, []>(
        `SELECT n.exam, n.data FROM notifications n
      WHERE version=(SELECT MAX(version) FROM notifications WHERE exam=n.exam) ORDER BY n.exam`,
      )
      .all()
      .map(({ exam, data }) => ({
        examId: exam,
        notification: notificationSchema.parse(JSON.parse(data)),
      }));
  }

  changes(exam: string) {
    return this.db
      .query<{ version: number; data: string; changes: string }, [string]>(
        'SELECT version,data,changes FROM notifications WHERE exam=? ORDER BY version',
      )
      .all(exam)
      .map(({ version, data, changes }) => ({
        version,
        notification: notificationSchema.parse(JSON.parse(data)),
        changes: JSON.parse(changes) as RuleChange[],
      }));
  }

  calendar() {
    const rows = this.db
      .query<Row, []>("SELECT * FROM documents WHERE events <> '[]'")
      .all();
    return rows
      .flatMap((row) =>
        (JSON.parse(row.events) as CalendarEvent[]).map((event) => ({
          ...event,
          authority: row.authority,
          title: row.title,
          documentId: row.id,
          sourceUrl: row.url,
          examId: row.classification === 'notice' ? this.root(row) : row.parent,
          reviewStatus: 'pending' as const,
        })),
      )
      .sort(
        (a, b) =>
          a.date.localeCompare(b.date) ||
          a.documentId.localeCompare(b.documentId) ||
          a.kind.localeCompare(b.kind),
      );
  }
}
