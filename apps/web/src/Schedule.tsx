import { useEffect, useState } from 'react';
import { deadlineKey } from '@rejectionguard/validation-engine';
import type { DateRule, Rule } from '@rejectionguard/rule-schema';
import { displayDate, type Examination } from './preflight/catalog';
export function schedule(rules: Rule[]) {
  return rules.filter(
    (r): r is DateRule =>
      r.type === 'date' &&
      r.verified &&
      r.reviewStatus === 'approved' &&
      (!r.timezone ||
        ['Asia/Kolkata', 'IST', 'Asia/Calcutta'].includes(r.timezone)) &&
      /application|fee|exam|testdate/.test(deadlineKey(r.event)),
  );
}
const day = 86400000;
export function closing(rules: Rule[], now = Date.now()) {
  const dates = schedule(rules).filter(
    (r) =>
      ['applicationwindow', 'applicationdeadline'].includes(
        deadlineKey(r.event),
      ) &&
      (deadlineKey(r.event) !== 'applicationwindow' || r.endDate),
  );
  const first = dates[0];
  if (!first) return '';
  const end = first.endDate ?? first.date;
  if (dates.some((d) => (d.endDate ?? d.date) !== end || d.time !== first.time))
    return 'Check closing dates by post';
  const delta =
    (Date.parse(end) -
      Date.parse(new Date(now + 19800000).toISOString().slice(0, 10))) /
    day;
  const past =
    now > Date.parse(end + 'T' + (first.time ?? '23:59:59.999') + '+05:30');
  return (
    (first.tentative ? 'Tentative · ' : '') +
    (past
      ? 'Closed'
      : delta === 0
        ? 'Closes today'
        : 'Closes in ' + delta + (delta === 1 ? ' day' : ' days')) +
    ' · ' +
    displayDate(end) +
    (first.time ? ' · ' + first.time + ' IST' : '')
  );
}
function escapeText(s: string) {
  return s
    .replace(/\\/g, '\\\\')
    .replace(/[\r\n]+/g, '\\n')
    .replace(/[;,]/g, '\\$&');
}
function fold(line: string) {
  let size = 0,
    out = '';
  const encoder = new TextEncoder();
  for (const char of line) {
    const bytes = encoder.encode(char).length;
    if (size + bytes > 75) {
      out += '\r\n ';
      size = 1;
    }
    out += char;
    size += bytes;
  }
  return out;
}
const compact = (s: string) => s.replace(/[-:]/g, '');
export function calendarFile(
  exam: Examination,
  rules: Rule[],
  now = new Date(),
) {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//RejectionGuard//Examination dates//EN',
    'X-WR-TIMEZONE:Asia/Kolkata',
    'BEGIN:VTIMEZONE',
    'TZID:Asia/Kolkata',
    'BEGIN:STANDARD',
    'DTSTART:19700101T000000',
    'TZOFFSETFROM:+0530',
    'TZOFFSETTO:+0530',
    'TZNAME:IST',
    'END:STANDARD',
    'END:VTIMEZONE',
  ];
  for (const r of schedule(rules)) {
    const last = r.endDate ?? r.date;
    const event = (timed: boolean) => {
      lines.push(
        'BEGIN:VEVENT',
        'UID:' +
          encodeURIComponent(exam.id + '-' + r.id) +
          (timed ? '-time' : '') +
          '@rejectionguard.pages.dev',
        'DTSTAMP:' + compact(now.toISOString().slice(0, 19)) + 'Z',
        'SUMMARY:' +
          escapeText(
            exam.title +
              ' — ' +
              r.event +
              (timed && r.endDate ? ' closes' : '') +
              (r.tentative ? ' (Tentative)' : ''),
          ),
        'STATUS:' + (r.tentative ? 'TENTATIVE' : 'CONFIRMED'),
      );
      if (timed && r.time)
        lines.push(
          'DTSTART;TZID=Asia/Kolkata:' +
            compact(last) +
            'T' +
            compact(r.time).padEnd(6, '0').slice(0, 6),
        );
      else
        lines.push(
          'DTSTART;VALUE=DATE:' + compact(r.date),
          'DTEND;VALUE=DATE:' +
            compact(
              new Date(Date.parse(last) + day).toISOString().slice(0, 10),
            ),
        );
      lines.push('END:VEVENT');
    };
    if (!r.time || r.endDate) event(false);
    if (r.time) event(true);
  }
  return [...lines, 'END:VCALENDAR', ''].map(fold).join('\r\n');
}
export function Schedule({
  exam,
  rules = exam.rules,
}: {
  exam: Examination;
  rules?: Rule[];
}) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(id);
  }, []);
  if (!schedule(rules).length) return null;
  function save() {
    const url = URL.createObjectURL(
      new Blob([calendarFile(exam, rules)], {
        type: 'text/calendar;charset=utf-8',
      }),
    );
    const link = document.createElement('a');
    link.href = url;
    link.download = 'exam-dates.ics';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return (
    <div className="rg-actions">
      <strong>{closing(rules, now)}</strong>
      <button type="button" className="rg-link" onClick={save}>
        Add to calendar
      </button>
    </div>
  );
}
