import { useEffect, useState, type FormEvent } from 'react';
import {
  examIdSchema,
  preferencesSchema,
  profileApplicant,
  profileSchema,
  syncSchema,
  type Preferences,
  type Profile,
  type SyncState,
} from '@rejectionguard/alerts';
import { notificationSchema, type Rule } from '@rejectionguard/rule-schema';
import { validateApplication } from '@rejectionguard/validation-engine';
import { examinations } from '../preflight/catalog';

const accountKey = 'rg-alert-sync-key';
export const profileKey = 'rg-eligibility-profile';

type LocalProfile = Profile & { serviceYears?: number };
export function localProfile(): LocalProfile {
  const saved = read(profileKey);
  if (!saved || typeof saved !== 'object') return {};
  const { serviceYears, ...base } = saved as Record<string, unknown>;
  return {
    ...profileSchema.safeParse(base).data,
    serviceYears:
      typeof serviceYears === 'number' &&
      Number.isInteger(serviceYears) &&
      serviceYears >= 0 &&
      serviceYears <= 120
        ? serviceYears
        : undefined,
  };
}
const watchKey = 'rg-watchlist';
const base = '/api/v1/alerts';
const empty: Preferences = {
  watchlist: [],
  deadlines: true,
  corrigenda: true,
  background: { enabled: false },
};
type Exam = {
  id: string;
  title: string;
  rules: Rule[];
  posts: { code: string; title: string }[];
  archived?: boolean;
};

function read(key: string): unknown {
  try {
    const value = localStorage.getItem(key);
    return value ? JSON.parse(value) : undefined;
  } catch {
    return undefined;
  }
}

function write(key: string, data: unknown) {
  try {
    if (data === undefined) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(data));
  } catch {
    throw new Error('This browser could not save the changes.');
  }
}

function savedKey(): string {
  const value = read(accountKey);
  return typeof value === 'string' && /^[A-Za-z0-9_-]{43}$/u.test(value)
    ? value
    : '';
}

async function request(
  path: string,
  key = '',
  method = 'GET',
  data?: unknown,
): Promise<unknown> {
  const response = await fetch(path, {
    method,
    headers: {
      ...(key ? { Authorization: 'Bearer ' + key } : {}),
      ...(data === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    ...(data === undefined ? {} : { body: JSON.stringify(data) }),
  });
  if (!response.ok) {
    const value = (await response.json().catch(() => undefined)) as
      | { error?: unknown }
      | undefined;
    throw new Error(
      typeof value?.error === 'string'
        ? value.error
        : 'The alert service is unavailable.',
    );
  }
  return response.status === 204 ? undefined : response.json();
}

function parseExams(payload: unknown): Exam[] {
  if (!Array.isArray(payload)) return [];
  return payload.flatMap(
    (entry: { examId?: unknown; notification?: unknown } | null) => {
      const id = examIdSchema.safeParse(entry?.examId);
      const parsed = notificationSchema.safeParse(entry?.notification);
      return id.success && parsed.success
        ? [
            {
              id: id.data,
              title: parsed.data.title,
              rules: parsed.data.rules,
              posts: parsed.data.posts,
            },
          ]
        : [];
    },
  );
}

const archive: Exam[] = examinations.map(({ id, title, rules, posts }) => ({
  id,
  title,
  rules,
  posts,
  archived: true,
}));

function localResult(exam: Exam, profile: Profile, postCode?: string) {
  const rules = exam.rules.filter(
    ({ type }) =>
      type === 'age' ||
      type === 'relaxation' ||
      type === 'qualification' ||
      type === 'certificate',
  );
  const { summary } = validateApplication({
    rules,
    applicant: profileApplicant(profile),
    context: { postCode, requirementsComplete: false },
  });
  const post = exam.posts.find(({ code }) => code === postCode);
  return `${post ? post.title + ' · ' : ''}${summary.pass} pass · ${Math.max(0, summary.review - 1)} review · ${summary.fail} fail`;
}

function pushKey(text: string) {
  const padded = text
    .replace(/-/gu, '+')
    .replace(/_/gu, '/')
    .padEnd(Math.ceil(text.length / 4) * 4, '=');
  return Uint8Array.from(atob(padded), (char) => char.charCodeAt(0));
}

export function AlertPanel() {
  const [profile, setProfile] = useState<LocalProfile>(localProfile);
  const [draft, setDraft] = useState<LocalProfile>(profile);
  const [local, setLocal] = useState<Preferences>(
    () => preferencesSchema.safeParse(read(watchKey)).data ?? empty,
  );
  const [key, setKey] = useState(savedKey);
  const [enteredKey, setEnteredKey] = useState('');
  const [synced, setSynced] = useState<SyncState>();
  const [syncEnabled, setSyncEnabled] = useState(false);
  const [publicKey, setPublicKey] = useState('');
  const [serverExams, setServerExams] = useState<Exam[]>([]);
  const [available, setAvailable] = useState(true);
  const [pushEnabled, setPushEnabled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const exams = [...serverExams, ...archive];
  const saved = new Map(local.watchlist.map((item) => [item.examId, item]));

  useEffect(() => {
    let active = true;
    void request('/api/v1/exams')
      .then((data) => {
        if (active) setServerExams(parseExams(data));
      })
      .catch(() => {
        if (active) setAvailable(false);
      });
    void request(base + '/config')
      .then((data) => {
        const config = data as
          | { publicKey?: unknown; syncEnabled?: unknown }
          | undefined;
        if (active) setSyncEnabled(config?.syncEnabled === true);
        const key = config?.publicKey;
        if (active && typeof key === 'string') setPublicKey(key);
      })
      .catch(() => {});
    if ('serviceWorker' in navigator) {
      void navigator.serviceWorker
        .getRegistration()
        .then((registration) => registration?.pushManager.getSubscription())
        .then((subscription) => {
          if (active) setPushEnabled(Boolean(subscription));
        })
        .catch(() => {});
    }
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!key || !syncEnabled) return;
    let active = true;
    void request(base + '/preferences', key)
      .then((data) => {
        if (active) setSynced(syncSchema.parse(data));
      })
      .catch(() => {
        if (active)
          setNotice(
            'Could not read the synchronized settings. Reconnect with your sync key.',
          );
      });
    return () => {
      active = false;
    };
  }, [key, syncEnabled]);

  function updateLocal(value: Preferences) {
    const preferences = { ...value, background: { enabled: false as const } };
    try {
      write(watchKey, preferences);
      setLocal(preferences);
    } catch (error) {
      setNotice((error as Error).message);
    }
  }

  function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try {
      const { serviceYears, ...base } = draft;
      const saved = { ...profileSchema.parse(base), serviceYears };
      write(profileKey, saved);
      setProfile(saved);
      setNotice('Profile saved in this browser.');
    } catch {
      setNotice('Check the dates and qualification before saving.');
    }
  }

  async function action(operation: () => Promise<void>) {
    setBusy(true);
    setNotice('');
    try {
      await operation();
    } catch (error) {
      setNotice(
        error instanceof Error ? error.message : 'The alert request failed.',
      );
    } finally {
      setBusy(false);
    }
  }

  async function connect(next: string, state?: SyncState) {
    if (!/^[A-Za-z0-9_-]{43}$/u.test(next))
      throw new Error('Enter a valid sync key.');
    const remote =
      state ?? syncSchema.parse(await request(base + '/preferences', next));
    write(accountKey, next);
    setKey(next);
    setSynced(remote);
    if (!state) updateLocal(remote.preferences);
    setEnteredKey('');
    setNotice(
      state
        ? 'Sync key created. Save it to connect another device.'
        : 'Synced watchlist and settings loaded.',
    );
  }

  async function sync(background?: boolean) {
    if (!key || !synced) throw new Error('Connect a sync key first.');
    const selected =
      background === undefined
        ? synced.preferences.background
        : background
          ? {
              enabled: true as const,
              profile: profileSchema.strip().parse(profile),
            }
          : { enabled: false as const };
    const candidate = syncSchema.safeParse({
      revision: synced.revision,
      preferences: { ...local, background: selected },
    });
    if (!candidate.success)
      throw new Error(
        'Save a birth date, qualification and completion date before enabling background matching.',
      );
    const next = syncSchema.parse(
      await request(base + '/preferences', key, 'PUT', candidate.data),
    );
    setSynced(next);
    setNotice(
      background === true
        ? 'Background matching enabled.'
        : background === false
          ? 'Background matching disabled and the synced profile removed.'
          : 'Watchlist and alert settings synced.',
    );
  }

  async function enablePush() {
    if (
      !key ||
      !publicKey ||
      !('serviceWorker' in navigator) ||
      !('PushManager' in window) ||
      !('Notification' in window)
    )
      throw new Error(
        'Web Push needs a sync key, a configured server and a supported secure browser.',
      );
    const permission = await Notification.requestPermission();
    if (permission !== 'granted')
      throw new Error('Browser notification permission was not granted.');
    const scope = new URL(import.meta.env.BASE_URL, window.location.href);
    await navigator.serviceWorker.register(new URL('alerts-sw.js', scope), {
      scope: scope.pathname,
    });
    const registration = await navigator.serviceWorker.ready;
    const existing = await registration.pushManager.getSubscription();
    const subscription =
      existing ??
      (await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: pushKey(publicKey),
      }));
    try {
      await request(base + '/subscribe', key, 'POST', subscription.toJSON());
    } catch (error) {
      if (!existing) await subscription.unsubscribe();
      throw error;
    }
    setPushEnabled(true);
    setNotice('Web Push enabled on this device.');
  }

  async function disablePush() {
    const registration = await navigator.serviceWorker.getRegistration();
    const subscription = await registration?.pushManager.getSubscription();
    if (subscription) {
      await request(base + '/subscribe', key, 'DELETE', {
        endpoint: subscription.endpoint,
      });
      await subscription.unsubscribe();
    }
    setPushEnabled(false);
    setNotice('Web Push disabled on this device.');
  }

  return (
    <section className="rg-stack" aria-labelledby="alert-heading">
      <header className="rg-stack">
        <h1 id="alert-heading">Eligibility and alerts</h1>
        <p>
          Compare recorded age and qualification checks and save examinations to
          your watchlist.
        </p>
      </header>
      <form className="rg-panel rg-stack" onSubmit={saveProfile}>
        <h2>Local profile</h2>
        <div className="rg-fields">
          <label>
            Date of birth
            <input
              type="date"
              value={draft.dateOfBirth ?? ''}
              onChange={(event) =>
                setDraft({
                  ...draft,
                  dateOfBirth: event.target.value || undefined,
                })
              }
            />
          </label>
          <label>
            Reservation category
            <select
              value={draft.category ?? ''}
              onChange={(event) =>
                setDraft({
                  ...draft,
                  category: (event.target.value ||
                    undefined) as Profile['category'],
                })
              }
            >
              <option value="">Choose category</option>
              <option value="ur">Unreserved</option>
              <option value="obc">OBC</option>
              <option value="sc">SC</option>
              <option value="st">ST</option>
              <option value="ews">EWS</option>
              <option value="pwd">PwBD</option>
            </select>
          </label>
          <label>
            Qualification
            <select
              value={draft.qualification ?? ''}
              onChange={(event) =>
                setDraft({
                  ...draft,
                  qualification: (event.target.value ||
                    undefined) as Profile['qualification'],
                })
              }
            >
              <option value="">Choose qualification</option>
              <option value="secondary">10th</option>
              <option value="higher secondary">12th</option>
              <option value="diploma">Diploma</option>
              <option value="bachelor">Bachelor’s degree</option>
              <option value="master">Master’s degree</option>
              <option value="doctorate">Doctorate</option>
            </select>
          </label>
          <label>
            Completed years of qualifying service
            <input
              type="number"
              min="0"
              max="120"
              step="1"
              value={draft.serviceYears ?? ''}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  serviceYears:
                    e.target.value === '' ? undefined : Number(e.target.value),
                })
              }
            />
          </label>
          <label>
            Completion date
            <input
              type="date"
              value={draft.completedOn ?? ''}
              onChange={(event) =>
                setDraft({
                  ...draft,
                  completedOn: event.target.value || undefined,
                })
              }
            />
          </label>
        </div>
        <div className="rg-actions">
          <button className="rg-button" type="submit">
            Save local profile
          </button>
          <button
            className="rg-button secondary"
            type="button"
            onClick={() => {
              try {
                write(profileKey, undefined);
                setDraft({});
                setProfile({});
                setNotice('Local profile cleared.');
              } catch (error) {
                setNotice((error as Error).message);
              }
            }}
          >
            Clear local profile
          </button>
        </div>
      </form>
      <section className="rg-panel rg-stack">
        <h2>Examination watchlist</h2>
        {!available && (
          <p className="rg-note">
            Live catalog unavailable. Saved examinations and the archived demo
            are available locally.
          </p>
        )}
        <p className="rg-meta">
          {local.watchlist.length} saved · Check full requirements in the
          official notice.
        </p>
        {[
          ...exams,
          ...local.watchlist
            .filter(({ examId }) => !exams.some(({ id }) => id === examId))
            .map(
              ({ examId }) =>
                ({ id: examId, title: examId, posts: [], rules: [] }) as Exam,
            ),
        ].map((exam) => (
          <article className="rg-exam-card rg-rule" key={exam.id}>
            <div className="rg-stack">
              <h3>{exam.title}</h3>
              {exam.archived && <p className="rg-meta">Archived demo</p>}
              {exam.rules.length > 0 && (
                <p className="rg-meta">
                  {localResult(
                    exam,
                    profile,
                    saved.has(exam.id)
                      ? saved.get(exam.id)?.postCode
                      : exam.posts[0]?.code,
                  )}
                </p>
              )}
              {saved.has(exam.id) && exam.posts.length > 0 && (
                <label className="rg-field">
                  Post for {exam.title}
                  <select
                    value={saved.get(exam.id)?.postCode ?? ''}
                    onChange={(event) =>
                      updateLocal({
                        ...local,
                        watchlist: local.watchlist.map((entry) =>
                          entry.examId === exam.id
                            ? {
                                ...entry,
                                postCode: event.target.value || undefined,
                              }
                            : entry,
                        ),
                      })
                    }
                  >
                    <option value="">General rules</option>
                    {exam.posts.map(({ code, title }) => (
                      <option key={code} value={code}>
                        {title}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>
            <button
              type="button"
              className="rg-button secondary"
              onClick={() => {
                if (!saved.has(exam.id) && local.watchlist.length >= 100) {
                  setNotice('The watchlist can hold up to 100 examinations.');
                  return;
                }
                updateLocal({
                  ...local,
                  watchlist: saved.has(exam.id)
                    ? local.watchlist.filter(({ examId }) => examId !== exam.id)
                    : [
                        ...local.watchlist,
                        { examId: exam.id, postCode: exam.posts[0]?.code },
                      ],
                });
              }}
            >
              {saved.has(exam.id)
                ? 'Remove from watchlist'
                : 'Add to watchlist'}
            </button>
          </article>
        ))}
      </section>
      <section className="rg-panel rg-stack">
        <h2>Sync and notifications</h2>
        {!syncEnabled ? (
          <p>
            Sync is unavailable. Your profile and watchlist can still be saved
            on this device.
          </p>
        ) : (
          <>
            <p className="rg-meta">
              Create a sync key to share your watchlist and alert preferences
              between devices. Keep the key private.
            </p>
            {key ? (
              <>
                <details className="rg-rule">
                  <summary>Show sync key</summary>
                  <input
                    aria-label="Sync key for another device"
                    readOnly
                    value={key}
                  />
                </details>
                <label className="rg-checkline">
                  <input
                    type="checkbox"
                    checked={local.deadlines}
                    onChange={(event) =>
                      updateLocal({ ...local, deadlines: event.target.checked })
                    }
                  />
                  Deadline reminders
                </label>
                <label className="rg-checkline">
                  <input
                    type="checkbox"
                    checked={local.corrigenda}
                    onChange={(event) =>
                      updateLocal({
                        ...local,
                        corrigenda: event.target.checked,
                      })
                    }
                  />
                  Reviewed corrigendum alerts
                </label>
                <div className="rg-actions">
                  <button
                    className="rg-button secondary"
                    type="button"
                    disabled={busy || !synced}
                    onClick={() => void action(() => sync())}
                  >
                    Sync watchlist and settings
                  </button>
                  <button
                    className="rg-button secondary"
                    type="button"
                    disabled={busy}
                    onClick={() => void action(() => connect(key))}
                  >
                    Load synced settings
                  </button>
                  <button
                    className="rg-button secondary"
                    type="button"
                    disabled={busy || (!publicKey && !pushEnabled)}
                    onClick={() =>
                      void action(pushEnabled ? disablePush : enablePush)
                    }
                  >
                    {pushEnabled ? 'Disable Web Push' : 'Enable Web Push'}
                  </button>
                  <button
                    className="rg-button secondary"
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      if (
                        !window.confirm(
                          'Delete the sync account and its subscriptions on all devices?',
                        )
                      )
                        return;
                      void action(async () => {
                        await request(base + '/account', key, 'DELETE');
                        write(accountKey, undefined);
                        setKey('');
                        setSynced(undefined);
                        setNotice(
                          'Sync account deleted. Your local profile and watchlist are still available.',
                        );
                      });
                    }}
                  >
                    Delete sync account
                  </button>
                </div>
                {!publicKey && (
                  <p className="rg-meta">
                    Web Push is unavailable on this server.
                  </p>
                )}
                <h3>Background matching</h3>
                <p>
                  Enable this to share your saved birth date, category and
                  qualification details with the server for matching alerts.
                </p>
                <div>
                  <button
                    type="button"
                    className="rg-button secondary"
                    disabled={busy || !synced}
                    onClick={() =>
                      void action(() =>
                        sync(!synced?.preferences.background.enabled),
                      )
                    }
                  >
                    {synced?.preferences.background.enabled
                      ? 'Disable background matching'
                      : 'Enable background matching'}
                  </button>
                </div>
              </>
            ) : (
              <div className="rg-stack">
                <div>
                  <button
                    className="rg-button secondary"
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void action(async () => {
                        const fresh = (await request(
                          base + '/account',
                          '',
                          'POST',
                          {},
                        )) as { key: string; state: SyncState };
                        await connect(fresh.key, syncSchema.parse(fresh.state));
                      })
                    }
                  >
                    Create sync key
                  </button>
                </div>
                <form
                  className="rg-actions"
                  onSubmit={(event) => {
                    event.preventDefault();
                    void action(() => connect(enteredKey.trim()));
                  }}
                >
                  <label className="rg-field">
                    Existing sync key
                    <input
                      type="password"
                      autoComplete="off"
                      value={enteredKey}
                      onChange={(event) => setEnteredKey(event.target.value)}
                    />
                  </label>
                  <button
                    className="rg-button secondary self-end"
                    type="submit"
                    disabled={busy || !enteredKey.trim()}
                  >
                    Connect device
                  </button>
                </form>
              </div>
            )}
          </>
        )}
        <p role="status">{notice}</p>
      </section>
    </section>
  );
}
