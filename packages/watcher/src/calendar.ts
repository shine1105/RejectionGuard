import type { Page } from '@rejectionguard/rule-compiler/compile';
import { dateOnly, eventSchema, type CalendarEvent } from './model';

const labels: [CalendarEvent['kind'], RegExp][] = [
  [
    'application-open',
    /(?:commencement|start|opening) of (?:online )?(?:registration|applications?)|dates? for submission of online applications?|online registration including edit/iu,
  ],
  [
    'application-deadline',
    /last date(?: and time)? for (?:receipt|submission|filling up) of (?:online )?applications?|last date (?:to apply|for applying)|(?:closure|closing date) of (?:online )?registration/iu,
  ],
  [
    'exam',
    /(?:date of commencement of |date of |schedule of )(?:the )?(?:(?:preliminary|main|online) )?examination\b/iu,
  ],
];
const numericDate = /(?<!\d)\d{1,2}[./-]\d{1,2}[./-]\d{4}(?!\d)/gu;
const isoDate = /(?<!\d)\d{4}-\d{2}-\d{2}(?!\d)/gu;
const registrationRow = /^online registration including edit\/modification$/iu;
const registrationContinuation = /^of application by candidates$/iu;
const dateRange =
  /^\d{1,2}[./-]\d{1,2}[./-]\d{4}\s+to\s+\d{1,2}[./-]\d{1,2}[./-]\d{4}$/iu;
const tentative = /\b(?:tentative|likely|provisional)\b/iu;

export function extractCalendar(pages: Page[]): CalendarEvent[] {
  const results = new Map<string, CalendarEvent>();
  for (const page of pages) {
    const lines = page.text
      .split(/\r?\n/u)
      .map((line) => line.trim().replace(/\s+/gu, ' '))
      .filter(Boolean);
    for (const [index, line] of lines.entries()) {
      let quote = line;
      if (
        registrationRow.test(line) &&
        registrationContinuation.test(lines[index + 1] ?? '') &&
        dateRange.test(lines[index + 2] ?? '')
      )
        quote = lines.slice(index, index + 3).join(' ');
      if (quote.length > 350) continue;
      const label = labels.find(([, pattern]) => pattern.test(quote));
      if (!label) continue;
      const match = label[1].exec(quote)!;
      const tail = quote.slice(match.index + match[0].length);
      const found = [...tail.matchAll(numericDate), ...tail.matchAll(isoDate)]
        .sort((a, b) => a.index - b.index)
        .map(([date]) => date);
      const dates = found.map(dateOnly);
      if (!dates.length || dates.some((date) => !date)) continue;
      const [kind] = label;
      const foundEvents: [CalendarEvent['kind'], string | undefined][] = [
        [kind, dates[0]],
      ];
      if (
        dates.length === 2 &&
        kind === 'application-open' &&
        dates[0]! <= dates[1]! &&
        /\bto\b|[–—]/iu.test(quote)
      ) {
        foundEvents.push(['application-deadline', dates[1]]);
      } else if (dates.length !== 1) continue;
      for (const [eventKind, date] of foundEvents) {
        const event = eventSchema.parse({
          kind: eventKind,
          date,
          quote,
          page: page.page,
          tentative: tentative.test(quote) || tentative.test(page.text),
        });
        const key = JSON.stringify([event.kind, event.date]);
        if (!results.has(key)) results.set(key, event);
      }
    }
  }
  return [...results.values()].sort(
    (left, right) =>
      left.date.localeCompare(right.date) ||
      left.kind.localeCompare(right.kind),
  );
}
