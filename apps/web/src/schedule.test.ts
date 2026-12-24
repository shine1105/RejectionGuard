import { expect, test } from 'bun:test';
import { examinations } from './preflight/catalog';
import { calendarFile, closing } from './Schedule';
const exam = examinations[0];
const rule = exam.rules.find((r) => r.type === 'date')!;
test('Kolkata countdown crosses midnight and respects exact cutoff', () => {
  expect(closing([rule], Date.parse('2024-07-23T18:29Z'))).toContain(
    'Closes in 1 day',
  );
  expect(closing([rule], Date.parse('2024-07-23T18:30Z'))).toContain(
    'Closes today',
  );
  expect(closing([rule], Date.parse('2024-07-24T17:31Z'))).toContain('Closed');
});
test('calendar contains inclusive date window, clock cutoff, fee and exam', () => {
  const text = calendarFile(exam, [
    { ...rule, event: 'Application window', endDate: '2024-07-31' },
    { ...rule, id: 'fee', event: 'Fee payment deadline' },
    {
      ...rule,
      id: 'exam',
      event: 'Exam date',
      time: undefined,
      tentative: true,
    },
  ]);
  expect(text).toContain('DTEND;VALUE=DATE:20240801');
  expect(text).toContain('DTSTART;TZID=Asia/Kolkata:20240731T230000');
  expect(text.match(/BEGIN:VEVENT/g)).toHaveLength(4);
  expect(text).toContain('STATUS:TENTATIVE');
  expect(text.split('\r\n').every((s) => Buffer.byteLength(s) <= 75)).toBe(
    true,
  );
});
