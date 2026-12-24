import { expect, test } from 'bun:test';
import { pilot, isPilotEvidence } from './pilot';
import { WatcherStore } from './store';
import { officialUrl } from './model';

test('cross-document evidence is specific to the incorporated edition and examination', () => {
  const notice = {
    id: pilot.notice,
    url: pilot.noticeUrl,
    classification: 'notice',
    exam_key: pilot.key,
  };
  const gazette = {
    id: pilot.gazette,
    url: pilot.gazetteUrl,
    classification: 'other',
    exam_key: pilot.key,
  };
  expect(isPilotEvidence(notice, gazette)).toBe(true);
  for (const change of [
    { id: 'unrelated' },
    { url: 'https://example.test' },
    { classification: 'corrigendum' },
    { exam_key: 'other' },
  ]) {
    expect(isPilotEvidence({ ...notice, ...change }, gazette)).toBe(false);
    expect(isPilotEvidence(notice, { ...gazette, ...change })).toBe(false);
  }
});
test('external PDFs stay outside automatic discovery and changed Gazette bytes are rejected', () => {
  expect(() => officialUrl('UPSC', pilot.gazetteUrl, true)).toThrow();
  const store = new WatcherStore(':memory:');
  try {
    expect(() =>
      store.ingest(
        {
          title: 'Synthetic replacement',
          sourceUrl: pilot.gazetteUrl,
          authority: 'UPSC',
          classification: 'other',
          examKey: pilot.key,
        },
        new TextEncoder().encode('%PDF-synthetic'),
        [],
        [],
        '2026-12-22T00:00:00Z',
      ),
    ).toThrow('official');
    expect(store.listDocuments()).toEqual([]);
  } finally {
    store.close();
  }
});
