import type { DateRule } from '@rejectionguard/rule-schema';
import { result, type EvaluationContext } from './input';

const hour = 60 * 60 * 1000;
const deadlines = new Set([
  'applicationdeadline',
  'lastdateforapplication',
  'lastdateforreceiptofapplications',
  'applicationclosingdate',
  'feepaymentdeadline',
  'correctiondeadline',
  'applicationwindow',
  'correctionwindow',
  'submissiondeadline',
]);
const windows = new Set(['applicationwindow', 'correctionwindow']);

export function deadlineKey(event: string) {
  const key = event.toLowerCase().replace(/[^a-z]/gu, '');
  return [
    'lastdateforapplication',
    'lastdateforreceiptofapplications',
    'applicationclosingdate',
    'submissiondeadline',
  ].includes(key)
    ? 'applicationdeadline'
    : key;
}

function formatter(zone: string) {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: zone,
    calendar: 'iso8601',
    numberingSystem: 'latn',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });
}

function localTimestamp(format: Intl.DateTimeFormat, instant: number) {
  const parts = Object.fromEntries(
    format.formatToParts(instant).map(({ type, value }) => [type, value]),
  );
  return `${parts.year.padStart(4, '0')}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}`;
}

function resolveLocalTimestamp(format: Intl.DateTimeFormat, wall: string) {
  const utcGuess = Date.parse(wall + 'Z');
  const sampleOffsets = new Set(
    [-36, -24, -12, 0, 12, 24, 36].map((offsetHours) => {
      const sample = utcGuess + offsetHours * hour;
      return Date.parse(localTimestamp(format, sample) + 'Z') - sample;
    }),
  );
  const matches = [...sampleOffsets]
    .map((offset) => utcGuess - offset)
    .filter((instant) => localTimestamp(format, instant) === wall);
  return matches.length === 1 ? matches[0] : undefined;
}

export function checkDeadline(rule: DateRule, context: EvaluationContext) {
  const event = deadlineKey(rule.event);
  if (rule.tentative)
    return result(
      rule,
      'REVIEW',
      'DEADLINE_TENTATIVE',
      'This deadline is tentative.',
    );
  if (!deadlines.has(event) || (windows.has(event) && !rule.endDate)) {
    return result(
      rule,
      'REVIEW',
      'DATE_EVENT_UNSUPPORTED',
      'The date does not identify a supported deadline or a complete application window.',
    );
  }

  if (!context.now || !rule.timezone) {
    return result(
      rule,
      'REVIEW',
      'DEADLINE_CONTEXT_MISSING',
      'Confirm the current time and the notification’s timezone.',
    );
  }

  let format: Intl.DateTimeFormat;
  try {
    format = formatter(
      rule.timezone === 'IST' ? 'Asia/Kolkata' : rule.timezone,
    );
  } catch {
    return result(
      rule,
      'REVIEW',
      'TIMEZONE_UNSUPPORTED',
      'Confirm the timezone used by the official notification.',
    );
  }

  const now = Date.parse(context.now);
  const lastDate = rule.endDate ?? rule.date;
  const localDate = localTimestamp(format, now).slice(0, 10);
  if (windows.has(event) && localDate < rule.date) {
    return result(
      rule,
      'REVIEW',
      'APPLICATION_WINDOW_NOT_OPEN',
      `The application window opens on ${rule.date} in the published timezone.`,
    );
  }

  const openingTimeUnknown = windows.has(event) && rule.date === localDate;

  if (!rule.time) {
    return localDate > lastDate
      ? result(
          rule,
          'FAIL',
          'DEADLINE_PASSED',
          `The published deadline date (${lastDate}) has passed.`,
        )
      : result(
          rule,
          'REVIEW',
          'DEADLINE_TIME_UNKNOWN',
          `Confirm the closing time for ${lastDate}.`,
        );
  }

  if (!/^\d{2}:\d{2}(:\d{2})?$/u.test(rule.time)) {
    return result(
      rule,
      'REVIEW',
      'DEADLINE_TIME_UNSUPPORTED',
      'Confirm the published deadline time at minute or second precision.',
    );
  }
  const deadline = resolveLocalTimestamp(
    format,
    lastDate + 'T' + (rule.time.length === 5 ? rule.time + ':00' : rule.time),
  );
  if (deadline === undefined) {
    return result(
      rule,
      'REVIEW',
      'DEADLINE_TIME_AMBIGUOUS',
      'The published local deadline is ambiguous or cannot be represented.',
    );
  }
  if (now > deadline)
    return result(
      rule,
      'FAIL',
      'DEADLINE_PASSED',
      `The published deadline (${lastDate} ${rule.time} ${rule.timezone}) has passed.`,
    );
  if (openingTimeUnknown) {
    return result(
      rule,
      'REVIEW',
      'APPLICATION_OPENING_TIME_UNKNOWN',
      'Confirm the exact opening time on the official portal.',
    );
  }
  if (
    now === deadline ||
    deadline - now <= (context.deadlineReviewHours ?? 24) * hour
  ) {
    return result(
      rule,
      'REVIEW',
      'DEADLINE_APPROACHING',
      `The deadline is ${lastDate} at ${rule.time} ${rule.timezone}.`,
      'Check the official portal and complete submission promptly.',
    );
  }
  return result(
    rule,
    'PASS',
    'DEADLINE_OPEN',
    `The published deadline is ${lastDate} at ${rule.time} ${rule.timezone}.`,
  );
}
