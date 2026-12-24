import { Database } from 'bun:sqlite';
import { randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import {
  publishedEvents,
  notificationSchema,
  type Notification,
} from '../packages/rule-schema/src';
import { diffRules } from '../packages/watcher/src/changes';
import { readers } from '../packages/watcher/src/sources';
import { defaultStateFile } from '../packages/watcher/src/store';

export function catalogSQL(db: Database) {
  const release = randomUUID();
  const sql = [
    'CREATE TABLE IF NOT EXISTS rg_catalog(release TEXT,resource TEXT,part INTEGER,chunk TEXT NOT NULL,PRIMARY KEY(release,resource,part));',
    'CREATE TABLE IF NOT EXISTS rg_active(id INTEGER PRIMARY KEY CHECK(id=1),release TEXT NOT NULL);',
  ];
  let chunks = 0;
  function add(key: string, value: unknown) {
    const data = JSON.stringify(value);
    // Hex literals keep imported SQL independent of source punctuation and Wrangler statement splitting.
    const hex = (text: string) =>
      "CAST(X'" + Buffer.from(text).toString('hex') + "' AS TEXT)";
    if (Buffer.byteLength(key) > 1024)
      throw new Error('Catalog identifier too long.');
    let part = 0;
    for (const [chunk] of data.matchAll(/[\s\S]{1,10000}/gu)) {
      chunks++;
      sql.push(
        "INSERT INTO rg_catalog VALUES ('" +
          release +
          "'," +
          hex(key) +
          ',' +
          part++ +
          ',' +
          hex(chunk) +
          ');',
      );
    }
  }
  const exams = new Map<string, Notification>();
  const histories = new Map<string, unknown[]>();
  const docs = new Set<string>();
  const rows = db
    .query<
      { exam: string; source_id: string; data: string },
      []
    >('SELECT exam,source_id,data FROM notifications ORDER BY exam,version')
    .all();
  if (!rows.length)
    throw new Error('No published exams. Refusing to replace the catalog.');
  for (const row of rows) {
    const n = notificationSchema.parse(JSON.parse(row.data));
    if (
      !n.rules.length ||
      n.rules.some((r) => !r.verified || r.reviewStatus !== 'approved')
    )
      throw new Error('Unreviewed publication.');
    docs.add(row.source_id);
    for (const rule of n.rules) docs.add(rule.evidence.sourceDocumentId);
    const history = histories.get(row.exam) ?? [];
    history.push({
      version: n.version,
      notification: n,
      changes: diffRules(exams.get(row.exam)?.rules ?? [], n.rules),
    });
    histories.set(row.exam, history);
    exams.set(row.exam, n);
  }
  const source = db.query(
    'SELECT id,authority,url AS sourceUrl,title,hash AS pdfHash,classification,published AS publicationDate FROM documents WHERE id=?',
  );
  for (const id of docs) {
    const metadata = source.get(id);
    if (!metadata) throw new Error('Missing published source.');
    add('documents/' + encodeURIComponent(id), metadata);
  }
  for (const [id, n] of exams) {
    const key = 'exams/' + encodeURIComponent(id);
    add(key, n);
    add(key + '/rules', n.rules);
    add(key + '/posts', n.posts);
    add(key + '/changes', histories.get(id));
  }
  add(
    'exams',
    Array.from(exams, ([examId, notification]) => ({ examId, notification })),
  );
  add(
    'authorities',
    readers.map(({ authority, url }) => ({
      code: authority,
      noticeBoard: url,
    })),
  );
  add(
    'calendar',
    Array.from(exams, ([id, n]) => publishedEvents(id, n))
      .flat()
      .sort((a, b) => a.date.localeCompare(b.date)),
  );
  sql.push(
    `INSERT OR REPLACE INTO rg_active SELECT 1, '${release}' WHERE (SELECT COUNT(*) FROM rg_catalog WHERE release='${release}')=${chunks};`,
  );
  return sql.join('\n') + '\n';
}
if (import.meta.main) {
  const db = new Database(process.env.WATCHER_DB_PATH || defaultStateFile, {
    readonly: true,
  });
  try {
    const sql = db.transaction(() => catalogSQL(db))();
    mkdirSync('.rejectionguard', { recursive: true });
    const path = '.rejectionguard/catalog-' + randomUUID() + '.sql';
    writeFileSync(path, sql, { flag: 'wx' });
    console.log(path);
  } finally {
    db.close();
  }
}
