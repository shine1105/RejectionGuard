import { createHash } from 'node:crypto';
import webpush from 'web-push';
import {
  profileApplicant,
  type Profile,
  type PushTarget,
} from '@rejectionguard/alerts';
import type { Notification } from '@rejectionguard/rule-schema';
import {
  deadlineKey,
  validateApplication,
} from '@rejectionguard/validation-engine';
import { type WatcherStore } from '@rejectionguard/watcher';
import { type AlertStore, type Destination } from './store';

const digest = (value: string) =>
  createHash('sha256').update(value).digest('base64url').slice(0, 32);
type CatalogEntry = { examId: string; notification: Notification };
type Version = { version: number; notification: Notification };
type Message = { id: string; title: string; body: string };
type Push = (target: PushTarget, message: Message) => Promise<void>;

export function vapid() {
  const {
    VAPID_SUBJECT: subject,
    VAPID_PUBLIC_KEY: publicKey,
    VAPID_PRIVATE_KEY: privateKey,
  } = process.env;
  if (
    !subject ||
    !/^(?:mailto:[^\s@]+@[^\s@]+|https:\/\/[^\s]+)$/u.test(subject) ||
    !publicKey ||
    !/^[A-Za-z0-9_-]{87}$/u.test(publicKey) ||
    !privateKey ||
    !/^[A-Za-z0-9_-]{43}$/u.test(privateKey)
  )
    return;
  return { subject, publicKey, privateKey };
}

function message(key: string, title: string, body: string): Message {
  return { id: digest(key), title, body: body.slice(0, 220) };
}

function report(
  exam: Notification,
  profile: Profile,
  postCode: string | undefined,
  now: string,
) {
  return validateApplication({
    rules: exam.rules,
    applicant: profileApplicant(profile),
    context: {
      now,
      postCode,
      requirementsComplete: false,
      deadlineReviewHours: 24,
    },
  });
}

function potentiallyEligible(
  exam: Notification,
  profile: Profile,
  now: string,
) {
  return (
    exam.posts.length ? exam.posts.map(({ code }) => code) : [undefined]
  ).some((post) => {
    const result = report(exam, profile, post, now);
    const age = result.results.some(
      (check) => check.check === 'age' && check.status === 'PASS',
    );
    const qualification = result.results.some(
      (check) => check.check === 'qualification' && check.status === 'PASS',
    );
    const deadlineIds = new Set(
      exam.rules
        .filter(
          (rule) =>
            rule.type === 'date' &&
            ['applicationdeadline', 'applicationwindow'].includes(
              deadlineKey(rule.event),
            ),
        )
        .map(({ id }) => id),
    );
    const open = result.results.some(
      ({ ruleId, reasonCode }) =>
        ruleId &&
        deadlineIds.has(ruleId) &&
        (reasonCode === 'DEADLINE_OPEN' ||
          reasonCode === 'DEADLINE_APPROACHING'),
    );
    return age && qualification && open && result.summary.fail === 0;
  });
}

export function plan(
  destination: Pick<Destination, 'preferences' | 'baseline'>,
  exams: CatalogEntry[],
  history: ReadonlyMap<string, Version[]>,
  now: string,
) {
  const messages = new Map<string, Message>();
  const add = (entry: Message) => {
    messages.set(entry.id, entry);
  };
  const { preferences, baseline } = destination;
  for (const { examId, notification } of exams) {
    const watched = preferences.watchlist.find(
      (entry) => entry.examId === examId,
    );
    if (watched && preferences.corrigenda) {
      const amendments = new Set<string>();
      for (const entry of history.get(examId) ?? []) {
        const fresh = entry.notification.amendmentIds.filter(
          (id) => !amendments.has(id),
        );
        for (const id of fresh) amendments.add(id);
        if (fresh.length && entry.version > (baseline[examId] ?? 0))
          add(
            message(
              `amendment:${examId}:${entry.version}`,
              'Reviewed amendment',
              notification.title,
            ),
          );
      }
    }
    if (watched && preferences.deadlines) {
      const approaching = new Set(
        report(notification, {}, watched.postCode, now)
          .results.filter(
            ({ reasonCode }) => reasonCode === 'DEADLINE_APPROACHING',
          )
          .map(({ ruleId }) => ruleId),
      );
      for (const rule of notification.rules) {
        if (rule.type !== 'date' || !approaching.has(rule.id)) continue;
        const date = rule.endDate ?? rule.date;
        const event = deadlineKey(rule.event);
        add(
          message(
            JSON.stringify([
              'deadline',
              examId,
              event,
              date,
              rule.time,
              rule.timezone,
            ]),
            'Deadline within 24 hours',
            `${notification.title} · ${rule.event} · ${date} ${rule.time} ${rule.timezone}`,
          ),
        );
      }
    }
    if (
      preferences.background.enabled &&
      potentiallyEligible(notification, preferences.background.profile, now)
    ) {
      add(
        message(
          `match:${examId}`,
          'Possible examination match',
          `${notification.title} · Review the remaining requirements in RejectionGuard.`,
        ),
      );
    }
  }
  return [...messages.values()];
}

export function webPushSender(
  details: NonNullable<ReturnType<typeof vapid>>,
): Push {
  return async (target, item) => {
    await webpush.sendNotification(target, JSON.stringify(item), {
      vapidDetails: details,
      TTL: 3600,
      topic: item.id,
      timeout: 12_000,
    });
  };
}

export async function deliver(
  store: AlertStore,
  watcher: Pick<WatcherStore, 'exams' | 'changes'>,
  push: Push,
  now = new Date(),
) {
  const exams = watcher.exams();
  const destinations = store.destinations();
  const watchedIds = new Set(
    destinations.flatMap(({ preferences }) =>
      preferences.corrigenda
        ? preferences.watchlist.map(({ examId }) => examId)
        : [],
    ),
  );
  const history = new Map(
    [...watchedIds].map((id) => [id, watcher.changes(id)]),
  );
  const summary = { sent: 0, failed: 0, deferred: 0, expired: 0 };
  for (const destination of destinations) {
    if (
      destination.target.expirationTime != null &&
      destination.target.expirationTime <= now.getTime()
    ) {
      store.removeExpired(destination.id);
      summary.expired++;
      continue;
    }
    for (const item of plan(destination, exams, history, now.toISOString())) {
      if (!store.claim(destination, item.id, now.getTime())) continue;
      try {
        await push(destination.target, item);
      } catch (error) {
        const status =
          typeof error === 'object' && error && 'statusCode' in error
            ? error.statusCode
            : undefined;
        if (status === 404 || status === 410) {
          store.removeExpired(destination.id);
          summary.expired++;
          break;
        }
        if (status === 429) {
          store.finish(
            destination.id,
            item.id,
            'retry',
            now.getTime() + 15 * 60_000,
          );
          summary.deferred++;
        } else {
          store.finish(destination.id, item.id, 'failed');
          summary.failed++;
        }
        continue;
      }
      store.finish(destination.id, item.id, 'sent');
      summary.sent++;
    }
  }
  return summary;
}
