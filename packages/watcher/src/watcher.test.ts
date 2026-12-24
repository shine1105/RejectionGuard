import { expect, test } from 'bun:test';
import type { Rule } from '@rejectionguard/rule-schema';
import type { Page } from '@rejectionguard/rule-compiler/compile';
import { extractCalendar } from './calendar';
import { diffRules } from './changes';
import { officialUrl, type Discovery } from './model';
import { download, type Transport } from './network';
import { defaultIntervalMs, ingestDocument, pollAll, pollSource } from './poll';
import { readers, parseIbps, parseUpsc } from './sources';
import { WatcherStore } from './store';

const now = '2026-07-30T12:00:00.000Z';
const bytes = (label: string) => new TextEncoder().encode('%PDF-1.7\n' + label);
const page = (text: string, number = 1): Page => ({
  page: number,
  text,
  method: 'text',
  sections: [],
});
const url = 'https://www.ibps.in/index.php/crp-updates/';
const notice: Discovery = {
  authority: 'IBPS',
  title: 'Example notice',
  sourceUrl: 'https://www.ibps.in/example.pdf',
  classification: 'notice',
  examKey: 'ibps-po-mt-xvi',
  publicationDate: '2026-07-01',
};
const change: Discovery = {
  ...notice,
  classification: 'corrigendum',
  title: 'Example corrigendum',
  sourceUrl: 'https://www.ibps.in/corrigendum.pdf',
  publicationDate: '2026-07-20',
};
function rule(
  id: string,
  sourceDocumentId: string,
  date: string,
  quote: string,
): Rule {
  return {
    type: 'date',
    event: 'Application deadline',
    id,
    date,
    tentative: false,
    confidence: 1,
    verified: true,
    reviewStatus: 'approved',
    evidence: { sourceDocumentId, page: 1, quote },
  };
}

test('both official layouts parse direct PDFs and match amendments conservatively', async () => {
  const fixtures = (name: string) =>
    Bun.file(new URL(`../fixtures/${name}.html`, import.meta.url)).text();
  const ibps = parseIbps(await fixtures('ibps'), url);
  expect(ibps.map(({ classification }) => classification)).toEqual([
    'notice',
    'corrigendum',
    'calendar',
    'other',
  ]);
  expect(ibps[0].publicationDate).toBe('2026-07-01');
  expect(ibps.map(({ examKey }) => examKey).slice(0, 2)).toEqual([
    'ibps-po-mt-xvi',
    'ibps-po-mt-xvi',
  ]);
  const upsc = parseUpsc(await fixtures('upsc'), readers[1].url);
  expect(upsc).toHaveLength(2);
  expect(upsc[0]).toMatchObject({
    classification: 'notice',
    publicationDate: '2026-12-02',
  });
  expect(upsc.map(({ examKey }) => examKey)).toEqual([
    'upsc-example-examination-2027',
    'upsc-example-examination-2027',
  ]);
  expect(upsc[1].publicationDate).toBeUndefined();
});

test('calendar keeps dates with page evidence and skips invalid or ambiguous lines', () => {
  const events = extractCalendar([
    page(
      'Tentative schedule\nDates for submission of online applications 01-07-2026 to 26-07-2026\nDate of commencement of examination 30.08.2026',
      2,
    ),
    page(
      'Closure of online registration 31-02-2026\nLast date for receipt of applications 05.08.2026 or 10.08.2026',
      3,
    ),
  ]);
  expect(
    events.map(({ kind, date, page: number, tentative }) => [
      kind,
      date,
      number,
      tentative,
    ]),
  ).toEqual([
    ['application-open', '2026-07-01', 2, true],
    ['application-deadline', '2026-07-26', 2, true],
    ['exam', '2026-08-30', 2, true],
  ]);
  expect(events[1].quote).toContain('26-07-2026');
});

test('download never follows a redirect and retries a temporary server failure', async () => {
  expect(() =>
    officialUrl('UPSC', 'https://www.ibps.in/a.pdf', true),
  ).toThrow();
  expect(() =>
    officialUrl('IBPS', 'https://www.ibps.in.evil.example/a.pdf', true),
  ).toThrow();
  let called = 0;
  const transport: Transport = async (_url, options) => {
    called++;
    expect(options?.redirect).toBe('manual');
    expect(new Headers(options?.headers).get('user-agent')).toContain(
      'RejectionGuard',
    );
    return called === 1
      ? new Response(null, { status: 503 })
      : new Response(bytes('valid'));
  };
  expect(await download('IBPS', notice.sourceUrl, true, transport)).toEqual(
    bytes('valid'),
  );
  expect(called).toBe(2);
  const redirect: Transport = async () =>
    new Response(null, {
      status: 302,
      headers: { location: 'https://untrusted.example' },
    });
  await expect(
    download('IBPS', notice.sourceUrl, true, redirect),
  ).rejects.toThrow('302');
});

test('hash deduplication, same-URL replacement and ambiguity never guess a new parent', () => {
  const store = new WatcherStore(':memory:');
  try {
    const update = store.ingest(change, bytes('correction'), [], [], now);
    expect(store.listDocuments()[0].parent).toBeNull();
    const original = store.ingest(notice, bytes('original'), [], [], now);
    expect(
      store.listDocuments().find(({ id }) => id === update.id)?.parent,
    ).toBe(original.id);
    const copy = store.ingest(
      { ...notice, sourceUrl: 'https://www.ibps.in/mirror.pdf' },
      bytes('original'),
      [],
      [],
      now,
    );
    expect(copy).toEqual({ id: original.id, inserted: false });
    const replacement = store.ingest(notice, bytes('replaced'), [], [], now);
    expect(
      store.listDocuments().find(({ id }) => id === replacement.id)?.replaces,
    ).toBe(original.id);
    store.ingest(
      { ...notice, sourceUrl: 'https://www.ibps.in/another.pdf' },
      bytes('ambiguous'),
      [],
      [],
      now,
    );
    expect(
      store.listDocuments().find(({ id }) => id === update.id)?.parent,
    ).toBeNull();
    expect(store.link(update.id, replacement.id)).toBe(original.id);
    expect(store.listDocuments()).toHaveLength(4);
  } finally {
    store.close();
  }
});

test('reviewed versions require in-family page evidence and explicit publication', () => {
  const store = new WatcherStore(':memory:');
  try {
    const firstQuote = 'Last date for submission of applications 24.07.2026';
    const lastQuote = 'Last date for submission of applications 31.07.2026';
    const base = store.ingest(
      notice,
      bytes('notice'),
      [page(firstQuote)],
      [],
      now,
    ).id;
    const updated = store.ingest(
      change,
      bytes('corrigendum'),
      [page(lastQuote)],
      [],
      now,
    ).id;
    const first = rule('deadline-a', base, '2026-07-24', firstQuote);
    const second = rule('deadline-b', updated, '2026-07-31', lastQuote);
    expect(store.exams()).toEqual([]);
    expect(() =>
      store.publish({
        documentId: updated,
        baseVersion: 0,
        posts: [],
        rules: [second],
      }),
    ).toThrow('base notice');
    expect(() =>
      store.publish({
        documentId: base,
        baseVersion: 0,
        posts: [],
        rules: [{ ...first, reviewStatus: 'pending' }],
      }),
    ).toThrow('approved');
    const v1 = store.publish({
      documentId: base,
      baseVersion: 0,
      posts: [],
      rules: [first],
    });
    expect(store.latest(base)?.id).toBe(v1.id);
    expect(() =>
      store.publish({
        documentId: updated,
        baseVersion: 0,
        posts: [],
        rules: [second],
      }),
    ).toThrow('base version');
    expect(() =>
      store.publish({
        documentId: updated,
        baseVersion: 1,
        posts: [],
        rules: [{ ...second, evidence: { ...second.evidence, page: 2 } }],
      }),
    ).toThrow('cited page');
    const v2 = store.publish({
      documentId: updated,
      baseVersion: 1,
      posts: [],
      rules: [second],
    });
    expect(v2).toMatchObject({
      version: 2,
      supersededNotificationId: v1.id,
      amendmentIds: [updated],
    });
    expect(store.changes(base)[1].changes).toEqual([
      { kind: 'modified', before: first, after: second },
    ]);
    expect(
      diffRules(
        [first],
        [{ ...first, id: 'new-id', evidence: { ...first.evidence, page: 4 } }],
      ),
    ).toEqual([]);
  } finally {
    store.close();
  }
});

test('poll skips a concurrent lease, records errors, and retries failed extraction on the same hash', async () => {
  const store = new WatcherStore(':memory:');
  try {
    const authority = 'IBPS';
    const clock = () => new Date(now);
    const token = store.claim(authority, clock().getTime(), 1_000);
    const transport: Transport = async (input) => {
      if (String(input) === url) return new Response('<html></html>');
      throw new Error('Unexpected URL');
    };
    expect(
      await pollSource(store, readers[0], { transport, clock }),
    ).toBeUndefined();
    store.release(authority, token!);
    expect(
      await pollSource(store, readers[0], { transport, clock }),
    ).toMatchObject({
      status: 'error',
      lastAttempt: now,
      lastSuccess: null,
    });
    const cold = await ingestDocument(store, notice, bytes('retry'), {
      clock,
      pages: async () => {
        throw new Error('OCR unavailable');
      },
    });
    const warm = await ingestDocument(store, notice, bytes('retry'), {
      clock,
      pages: async () => [
        page('Last date for submission of applications 31.07.2026'),
      ],
    });
    expect(cold.extractionError).toBe('OCR unavailable');
    expect(warm).toMatchObject({ id: cold.id, inserted: false });
    expect(store.calendar()).toMatchObject([
      { reviewStatus: 'pending', date: '2026-07-31', page: 1 },
    ]);
  } finally {
    store.close();
  }
});

test('recognizes wrapped IBPS registration ranges and UPSC application labels', () => {
  const events = extractCalendar([
    page(
      'Activity Tentative Schedule\nOnline Registration including Edit/Modification\nof Application by candidates\n01-07-2026 to 21-07-2026',
    ),
    page('Last date for filling up of Application 22.12.2026'),
  ]);
  expect(events.map(({ date, kind }) => ({ date, kind }))).toEqual([
    { date: '2026-07-01', kind: 'application-open' },
    { date: '2026-07-21', kind: 'application-deadline' },
    { date: '2026-12-22', kind: 'application-deadline' },
  ]);
});

test('scheduler respects the six-hour interval across process runs', async () => {
  const store = new WatcherStore(':memory:');
  try {
    for (const { authority } of readers)
      store.setHealth({
        authority,
        lastAttempt: now,
        lastSuccess: now,
        status: 'ok',
        discovered: 0,
        inserted: 0,
        errors: [],
      });
    let calls = 0;
    const transport: Transport = async () => {
      calls++;
      return new Response('<html></html>');
    };
    const base = Date.parse(now);
    expect(
      await pollAll(store, defaultIntervalMs, {
        transport,
        clock: () => new Date(base + defaultIntervalMs - 1),
      }),
    ).toEqual([]);
    expect(calls).toBe(0);
    expect(
      await pollAll(store, defaultIntervalMs, {
        transport,
        clock: () => new Date(base + defaultIntervalMs),
      }),
    ).toHaveLength(2);
    expect(calls).toBe(2);
  } finally {
    store.close();
  }
});
