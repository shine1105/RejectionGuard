import { Database } from 'bun:sqlite';
import { expect, test } from 'bun:test';
import { catalogSQL } from '../../../scripts/d1-export';
import pages, { type CatalogDB } from './pages';

function request(db: Database, path: string, method = 'GET') {
  const DB: CatalogDB = {
    prepare(sql) {
      return {
        bind(key) {
          return {
            async all() {
              return {
                results: db.query<{ chunk: string }, [string]>(sql).all(key),
              };
            },
          };
        },
      };
    },
  };
  return pages.request('/api/v1/' + path, { method }, { DB });
}
test('D1 exports only published metadata and reconstructs large Unicode responses across chunks', async () => {
  const source = new Database(':memory:');
  const db = new Database(':memory:');
  try {
    source.exec(`CREATE TABLE notifications(exam,version,source_id,data);
    CREATE TABLE documents(id,authority,url,title,hash,classification,published,pages);
    INSERT INTO documents VALUES ('doc','IBPS','https://example.org/a','Synthetic','hash','notice','2030-01-01','private page'),('draft','IBPS','https://example.org/b','Unpublished','hash','notice','2030-01-01','draft text');`);
    expect(() => catalogSQL(source)).toThrow('No published exams');
    const rule = {
      id: 'deadline',
      type: 'date',
      event: 'Application deadline',
      date: '2030-01-31',
      tentative: false,
      verified: true,
      reviewStatus: 'approved',
      confidence: 1,
      evidence: {
        sourceDocumentId: 'doc',
        page: 1,
        quote: "Applicant's deadline; — தமிழில்",
      },
    };
    const n = {
      id: 'exam-v1',
      authority: 'IBPS',
      title: 'Synthetic',
      examinationCode: 'DEMO',
      year: 2030,
      sourceUrl: 'https://example.org/a',
      pdfHash: 'a'.repeat(64),
      publicationDate: '2030-01-01',
      posts: [{ code: 'DEMO', title: 'Synthetic' }],
      rules: Array.from({ length: 100 }, (_, i) => ({
        ...rule,
        id: 'rule' + i,
      })),
      version: 1,
      amendmentIds: [],
    };
    source
      .query("INSERT INTO notifications VALUES ('exam',1,'doc',?)")
      .run(JSON.stringify(n));
    const sql = catalogSQL(source);
    expect(sql.split('\n').every((s) => Buffer.byteLength(s) < 100000)).toBe(
      true,
    );
    db.exec(sql);
    expect(await (await request(db, 'exams')).json()).toEqual([
      { examId: 'exam', notification: n },
    ]);
    expect(await (await request(db, 'exams/exam/rules')).json()).toEqual(
      n.rules,
    );
    const calendar = await (await request(db, 'calendar')).json();
    expect(calendar).toContainEqual(
      expect.objectContaining({
        date: '2030-01-31',
        reviewStatus: 'approved',
        examId: 'exam',
      }),
    );
    expect((await request(db, 'documents/draft')).status).toBe(404);
    expect(await (await request(db, 'documents/doc')).text()).not.toContain(
      'private page',
    );
    expect((await request(db, 'exams/exam%27')).status).toBe(404);
    expect((await request(db, 'exams', 'POST')).status).toBe(405);
    expect((await request(db, 'alerts/config')).status).toBe(200);
    n.title = 'New release';
    const update = () =>
      source.query('UPDATE notifications SET data=?').run(JSON.stringify(n));
    update();
    const partial = catalogSQL(source).split('\n');
    partial.splice(2, 1);
    db.exec(partial.join('\n'));
    expect(await (await request(db, 'exams/exam')).json()).toMatchObject({
      title: 'Synthetic',
    });
    db.exec(catalogSQL(source));
    expect(await (await request(db, 'exams/exam')).json()).toEqual(n);
    n.rules[0].reviewStatus = 'pending';
    update();
    expect(() => catalogSQL(source)).toThrow('Unreviewed');
  } finally {
    db.close();
    source.close();
  }
});
test('D1 failure returns a generic error without exposing database details', async () => {
  const db = new Database(':memory:');
  try {
    const response = await request(db, 'exams');
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: 'Catalog unavailable.' });
  } finally {
    db.close();
  }
});
