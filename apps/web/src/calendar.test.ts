import { expect, test } from 'bun:test';
import { months } from './Calendar';
import { publishedEvents } from '@rejectionguard/rule-schema';
import { examinations } from './preflight/catalog';
test('calendar orders window endpoints by month and keeps tentative flags', () => {
  const exam = examinations[0];
  const date = exam.rules.find((r) => r.type === 'date')!;
  const entries = publishedEvents('test', {
    ...exam,
    rules: [
      {
        ...date,
        event: 'Application window',
        endDate: '2024-09-02',
        tentative: true,
      },
      { ...date, reviewStatus: 'pending' },
    ],
  });
  expect(entries).toHaveLength(2);
  const grouped = months(entries.reverse());
  expect([...grouped.keys()]).toEqual(['2024-07', '2024-09']);
  expect(grouped.get('2024-09')?.[0].tentative).toBe(true);
});
