import { extractPages } from '../packages/rule-compiler/src/pdf';
import { WatcherStore } from '../packages/watcher/src';
import { fixturePdf, fixtureText } from './demo-fixture';

const path = '.rejectionguard/demo-watcher.sqlite';
const store = new WatcherStore(path);
try {
  const bytes = fixturePdf();
  const pages = await extractPages(bytes, { ocr: false });
  const { id } = store.ingest(
    {
      title: 'Synthetic demo examination',
      authority: 'IBPS',
      sourceUrl: 'https://www.ibps.in/rejectionguard-synthetic-fixture.pdf',
      publicationDate: '2030-01-01',
      examKey: 'synthetic-demo',
      classification: 'notice',
    },
    bytes,
    pages,
    [
      {
        kind: 'application-deadline',
        page: 1,
        date: '2030-01-31',
        quote: fixtureText[3],
        tentative: false,
      },
    ],
    '2030-01-01T00:00:00Z',
  );
  if (!store.latest(id)) {
    store.publish({
      documentId: id,
      baseVersion: 0,
      posts: [{ code: 'DEMO', title: 'Synthetic post' }],
      rules: [
        {
          id: 'demo-deadline',
          type: 'date',
          event: 'Application deadline',
          date: '2030-01-31',
          tentative: false,
          verified: true,
          reviewStatus: 'approved',
          confidence: 1,
          evidence: { sourceDocumentId: id, page: 1, quote: fixtureText[3] },
        },
      ],
    });
  }
  console.log(JSON.stringify({ database: path, examId: id, synthetic: true }));
} finally {
  store.close();
}
