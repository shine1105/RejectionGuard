import { expect, test } from 'bun:test';
import type { Preferences, PushTarget } from '@rejectionguard/alerts';
import type { Notification, RuleMetadata } from '@rejectionguard/rule-schema';
import { deliver, plan } from './delivery';
import { AlertStore, Conflict } from './store';

const examId = 'synthetic-exam';
const now = new Date('2027-08-11T18:00:00Z');
const metadata: Omit<RuleMetadata, 'id'> = {
  evidence: {
    sourceDocumentId: 'synthetic-pdf',
    page: 4,
    quote: 'Synthetic notice for tests.',
  },
  confidence: 1,
  verified: true,
  reviewStatus: 'approved',
};
const notification: Notification = {
  id: 'synthetic-v2',
  authority: 'IBPS',
  title: 'Synthetic examiner',
  examinationCode: 'synthetic-2027',
  year: 2027,
  sourceUrl: 'https://www.ibps.in/example.pdf',
  pdfHash: 'a'.repeat(64),
  publicationDate: '2027-07-01',
  version: 2,
  amendmentIds: ['synthetic-corrigendum'],
  posts: [],
  rules: [
    {
      ...metadata,
      id: 'age',
      type: 'age',
      cutoffDate: '2027-08-12',
      minAge: 18,
      maxAge: 32,
    },
    {
      ...metadata,
      id: 'degree',
      type: 'qualification',
      level: 'bachelor',
      completedBy: '2027-08-12',
    },
    {
      ...metadata,
      id: 'application',
      type: 'date',
      date: '2027-08-12',
      time: '23:00',
      timezone: 'Asia/Kolkata',
      tentative: false,
      event: 'Application deadline',
    },
  ],
};
const profile = {
  dateOfBirth: '2001-01-02',
  category: 'ur',
  qualification: 'bachelor',
  completedOn: '2023-06-30',
} as const;
const watched: Preferences = {
  watchlist: [{ examId }],
  deadlines: true,
  corrigenda: true,
  background: { enabled: false },
};
const target: PushTarget = {
  endpoint: 'https://fcm.googleapis.com/fcm/send/synthetic',
  keys: { p256dh: 'A'.repeat(87), auth: 'B'.repeat(22) },
};
const exams = [{ examId, notification }];
const versions = [
  {
    version: 1,
    notification: { ...notification, version: 1, amendmentIds: [] },
  },
  { version: 2, notification },
];
const watcher = {
  exams: () => exams,
  changes: () => versions.map((entry) => ({ ...entry, changes: [] })),
};

test('planned reminders are only for watched, approaching deadlines and fresh reviewed amendments', () => {
  const history = new Map([[examId, versions]]);
  const dry = plan(
    { preferences: watched, baseline: { [examId]: 1 } },
    exams,
    history,
    now.toISOString(),
  );
  expect(dry.map(({ title }) => title)).toEqual([
    'Reviewed amendment',
    'Deadline within 24 hours',
  ]);
  expect(
    plan(
      { preferences: watched, baseline: { [examId]: 2 } },
      exams,
      history,
      '2027-08-12T18:00:00Z',
    ),
  ).toEqual([]);
  expect(
    plan(
      { preferences: { ...watched, watchlist: [] }, baseline: {} },
      exams,
      history,
      now.toISOString(),
    ),
  ).toEqual([]);
  const missingTime: Notification = {
    ...notification,
    rules: notification.rules.map((rule) =>
      rule.type === 'date' ? { ...rule, time: undefined } : rule,
    ),
  };
  expect(
    plan(
      { preferences: watched, baseline: { [examId]: 2 } },
      [{ examId, notification: missingTime }],
      history,
      now.toISOString(),
    ),
  ).toEqual([]);
});

test('background matching requires opt-in and approved matches with an open application deadline', () => {
  const preferences: Preferences = {
    ...watched,
    watchlist: [],
    background: { enabled: true, profile },
  };
  const result = plan(
    { preferences, baseline: {} },
    exams,
    new Map(),
    now.toISOString(),
  );
  expect(result.map(({ title }) => title)).toEqual([
    'Possible examination match',
  ]);
  expect(JSON.stringify(result)).not.toContain(profile.dateOfBirth);
  expect(
    plan(
      { preferences, baseline: {} },
      exams,
      new Map(),
      '2027-08-13T12:00:00Z',
    ),
  ).toEqual([]);
  const underage: Preferences = {
    ...preferences,
    background: {
      enabled: true,
      profile: { ...profile, dateOfBirth: '2015-01-01' },
    },
  };
  expect(
    plan(
      { preferences: underage, baseline: {} },
      exams,
      new Map(),
      now.toISOString(),
    ),
  ).toEqual([]);
});

test('sync keys isolate subscriptions and a consent change invalidates work planned earlier', () => {
  const store = new AlertStore(':memory:');
  try {
    const one = store.create();
    const two = store.create();
    store.subscribe(one.key, target);
    expect(() => store.subscribe(two.key, target)).toThrow(Conflict);
    const latest = new Map([[examId, 2]]);
    const opted: Preferences = {
      ...watched,
      background: { enabled: true, profile },
    };
    expect(
      store.update(one.key, { revision: 0, preferences: opted }, latest)
        ?.revision,
    ).toBe(1);
    expect(() =>
      store.update(one.key, { revision: 0, preferences: watched }, latest),
    ).toThrow(Conflict);
    const [old] = store.destinations();
    store.update(one.key, { revision: 1, preferences: watched }, latest);
    expect(store.claim(old, 'stale-message', now.getTime())).toBe(false);
    expect(store.get(one.key)?.preferences.background).toEqual({
      enabled: false,
    });
    expect(store.delete(one.key)).toBe(true);
    expect(store.destinations()).toHaveLength(0);
  } finally {
    store.close();
  }
});

test('concurrent delivery sends once, retries explicit throttling, and removes expired subscriptions', async () => {
  const store = new AlertStore(':memory:');
  try {
    const { key } = store.create();
    store.update(
      key,
      { revision: 0, preferences: { ...watched, corrigenda: false } },
      new Map([[examId, 2]]),
    );
    store.subscribe(key, target);
    let sends = 0;
    const throttled = async () => {
      if (++sends === 1) throw { statusCode: 429 };
    };
    await Promise.all([
      deliver(store, watcher, throttled, now),
      deliver(store, watcher, throttled, now),
    ]);
    expect(sends).toBe(1);
    await deliver(
      store,
      watcher,
      throttled,
      new Date(now.getTime() + 15 * 60_000),
    );
    await deliver(
      store,
      watcher,
      throttled,
      new Date(now.getTime() + 16 * 60_000),
    );
    expect(sends).toBe(2);
    store.subscribe(key, { ...target, endpoint: target.endpoint + '-expired' });
    const result = await deliver(
      store,
      watcher,
      async () => {
        throw { statusCode: 410 };
      },
      now,
    );
    expect(result.expired).toBe(1);
    expect(store.destinations()).toHaveLength(1);
  } finally {
    store.close();
  }
});
