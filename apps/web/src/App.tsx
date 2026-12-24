import { Verify } from './Verify';
import { Calendar } from './Calendar';
import { Timeline, updated } from './Timeline';
import { Schedule } from './Schedule';
import { useMemo, useEffect, useRef, useState } from 'react';
import { compareProfile } from './eligibility';
import { AlertPanel, localProfile } from './alerts/AlertPanel';
import { Vault } from './local/VaultPanel';
import { LocalTools } from './local/LocalTools';
import {
  displayDate,
  displayDeadline,
  examinations,
  type Examination,
} from './preflight/catalog';
import { ExamReady } from './preparation/ExamReady';
import { historySummary, restoreSummary } from './preflight/report-history';
import {
  ReportView,
  Preflight,
  RuleEvidence,
  type Report,
} from './preflight/Preflight';
import {
  examPath,
  matchesRoute,
  loadPublished,
  resolveEvidence,
} from './preflight/published';

function Catalog({ onOpen }: { onOpen: (exam: Examination) => void }) {
  const [matches, setMatches] = useState<ReturnType<typeof compareProfile>>();
  const [search, setSearch] = useState('');
  const [authority, setAuthority] = useState('');
  const [status, setStatus] = useState('all');
  const [published, setPublished] = useState<Examination[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const request = useRef<AbortController>(undefined);
  useEffect(() => {
    void load();
    return () => request.current?.abort();
  }, []);
  const isDemo = (exam: Examination) => exam.code === 'synthetic-demo';
  const catalog = [
    ...published.filter((exam) => !isDemo(exam)),
    ...examinations,
    ...published.filter(isDemo),
  ];
  const now = Date.now();

  async function load() {
    const controller = new AbortController();
    request.current = controller;
    setLoading(true);
    setFailed(false);
    try {
      const entries = await loadPublished(controller.signal);
      if (!controller.signal.aborted) setPublished(entries);
    } catch {
      if (!controller.signal.aborted) setFailed(true);
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }

  async function open(exam: Examination) {
    if (exam.version === undefined) {
      onOpen(exam);
      return;
    }
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    try {
      const evidenceSources = await resolveEvidence(exam, controller.signal);
      if (!controller.signal.aborted) onOpen({ ...exam, evidenceSources });
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  const visible = catalog.filter((exam) => {
    const matches = [
      exam.title,
      exam.code,
      exam.authority,
      ...(isDemo(exam) ? ['Demo'] : []),
      ...exam.posts.map(({ title }) => title),
    ].some((value) =>
      value.toLowerCase().includes(search.trim().toLowerCase()),
    );
    const applicationStatus = isDemo(exam)
      ? 'demo'
      : exam.version !== undefined
        ? 'published'
        : Date.parse(exam.deadline ?? '') < now
          ? 'archived'
          : 'active';
    return (
      matches &&
      (!authority || exam.authority === authority) &&
      (status === 'all' || status === applicationStatus)
    );
  });
  return (
    <div className="rg-stack">
      <section className="hero rg-hero">
        <div className="rg-stack">
          <h1>
            Validate before
            <br className="hidden sm:block" /> you submit.
          </h1>
          <p>
            Compare your details with the examination notice. Review the
            evidence behind each check.
          </p>
          <div className="rg-actions">
            <a className="rg-button hero-secondary" href="/calendar">
              Exam calendar
            </a>
            <a className="rg-button hero-secondary" href="#examinations">
              Browse examinations
            </a>
          </div>
        </div>
        <div className="checklist rg-ticket">
          <h2>Application checklist</h2>
          <ul>
            <li>Eligibility and cut-off dates</li>
            <li>Documents and identity</li>
            <li>Photo and signature requirements</li>
          </ul>
        </div>
      </section>
      <section
        className="rg-stack"
        id="examinations"
        aria-labelledby="catalog-title"
      >
        <div className="catalog-heading">
          <h2 id="catalog-title">Examinations</h2>
          <a className="rg-link" href="/how-we-verify">
            How we verify
          </a>
          <span role="status" className="rg-meta">
            {loading
              ? 'Checking for notices…'
              : busy
                ? 'Opening examination…'
                : visible.length === catalog.length
                  ? catalog.length + ' available'
                  : visible.length + ' of ' + catalog.length}
          </span>
        </div>
        {failed && (
          <div className="rg-note catalog-heading">
            <span role="status">
              Published examinations could not be loaded. Archived exams are
              still available.
            </span>
            <button
              type="button"
              className="rg-button secondary"
              onClick={() => void load()}
            >
              Retry
            </button>
          </div>
        )}
        <div className="rg-actions">
          <button
            className="rg-button"
            disabled={!published.length}
            onClick={() =>
              setMatches(
                matches ? undefined : compareProfile(published, localProfile()),
              )
            }
          >
            {matches ? 'Hide eligibility' : 'Check all exams'}
          </button>
          <a className="rg-link" href="#alerts">
            Edit local profile
          </a>
        </div>
        {matches && (
          <section className="rg-panel rg-stack">
            <h2>Profile matches</h2>
            <p>
              Based on your saved profile only. Check dates, service cutoffs and
              documents separately. Missing details need review.
            </p>
            {['Eligible', 'Review', 'Not eligible'].map((group) => {
              const rows = matches.filter((m) => m.group === group);
              return (
                <section key={group} className="rg-stack">
                  <h3>
                    {group} ({rows.length})
                  </h3>
                  {rows.map(({ exam, post, reasons }) => (
                    <div key={exam.id + ':' + post.code}>
                      <a className="rg-link" href={examPath(exam)}>
                        {exam.title} · {post.title}
                      </a>
                      <ul>
                        {reasons.map((reason) => (
                          <li key={reason}>{reason}</li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </section>
              );
            })}
          </section>
        )}
        <div className="rg-fields catalog-filters">
          <label>
            Search examinations
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search by exam or post"
            />
          </label>
          <label>
            Authority
            <select
              value={authority}
              onChange={(event) => setAuthority(event.target.value)}
            >
              <option value="">All authorities</option>
              {[...new Set(catalog.map((exam) => exam.authority))].map(
                (name) => (
                  <option key={name}>{name}</option>
                ),
              )}
            </select>
          </label>
          <label>
            Exam type
            <select
              value={status}
              onChange={(event) => setStatus(event.target.value)}
            >
              <option value="all">All exams</option>
              <option value="active">Open or upcoming</option>
              <option value="archived">Archived</option>
              <option value="published">Published notices</option>
              {published.some(isDemo) && <option value="demo">Demo</option>}
            </select>
          </label>
        </div>
        <div className="rg-stack">
          {visible.map((exam) => (
            <article
              className="rg-panel rg-exam-card"
              key={
                (exam.version === undefined ? 'archived:' : 'published:') +
                exam.id
              }
            >
              <div className="rg-stack">
                <p className="rg-meta">
                  <span
                    className="catalog-tag"
                    data-kind={
                      isDemo(exam)
                        ? 'demo'
                        : exam.version !== undefined
                          ? 'published'
                          : 'archive'
                    }
                  >
                    {isDemo(exam)
                      ? 'Demo'
                      : exam.version !== undefined
                        ? 'Published'
                        : Date.parse(exam.deadline ?? '') < now
                          ? 'Archived'
                          : 'Open or upcoming'}
                  </span>
                  {!isDemo(exam) &&
                    (exam.version === undefined ? exam.code : exam.authority)}
                </p>
                <h3>{exam.title}</h3>
                {updated(exam) && (
                  <span className="catalog-tag" data-kind="published">
                    Updated
                  </span>
                )}
                <Schedule exam={exam} />
                <p>
                  {isDemo(exam)
                    ? 'Practice with fictional requirements. No real application.'
                    : (exam.version === undefined
                        ? exam.authority + ' · '
                        : '') +
                      'Published ' +
                      displayDate(exam.published)}
                </p>
                {exam.code === 'cbi-dsp-ldce-2027' && (
                  <p className="rg-meta">
                    CBI departmental candidates only. Some conditions need
                    manual review.
                  </p>
                )}
              </div>
              <button
                className="rg-button secondary"
                type="button"
                disabled={busy}
                onClick={() => void open(exam)}
              >
                View examination
              </button>
            </article>
          ))}
          {!loading && !visible.length && (
            <p role="status" className="rg-panel">
              No examinations match these filters.
            </p>
          )}
        </div>
      </section>
      <LocalTools />
    </div>
  );
}

function ExaminationDetail({
  initialPost,
  exam,
  onStart,
  onSample,
  onPrepare,
  onBack,
}: {
  exam: Examination;
  initialPost?: string;
  onSample: (post: string) => void;
  onStart: (post: string) => void;
  onPrepare: (post: string) => void;
  onBack: () => void;
}) {
  const [post, setPost] = useState(initialPost ?? exam.posts[0]?.code ?? '');
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus();
  }, []);
  const rules = exam.rules.filter(
    (rule) => !rule.postCode || rule.postCode === post,
  );

  return (
    <article className="rg-stack">
      <button className="rg-link self-start" type="button" onClick={onBack}>
        ← All examinations
      </button>
      <header className="rg-panel rg-stack">
        <p className="rg-meta">
          {exam.authority} · {exam.code}
        </p>
        <h1 ref={heading} tabIndex={-1}>
          {exam.title}
        </h1>
        <p>{exam.summary}</p>
        <dl className="rg-dates">
          <div>
            <dt>Published</dt>
            <dd>{displayDate(exam.published)}</dd>
          </div>
          {exam.deadline && (
            <div>
              <dt>Original application deadline</dt>
              <dd>{displayDeadline(exam.deadline)}</dd>
            </div>
          )}
          {exam.version !== undefined && (
            <div>
              <dt>Pinned rule version</dt>
              <dd>{exam.version}</dd>
            </div>
          )}
        </dl>
        <Schedule exam={exam} rules={rules} />
        <p className="rg-note">
          {exam.version === undefined
            ? 'This archived snapshot contains selected rules from the original notice. Check for later changes.'
            : 'We can check some requirements automatically. Your report lists what you need to confirm yourself. Read the full notice for any other conditions.'}
        </p>
        <a
          className="rg-link self-start"
          href={exam.sourceUrl}
          target="_blank"
          rel="noreferrer"
        >
          {exam.version !== undefined
            ? 'Open publication PDF'
            : 'Open official notification'}
        </a>
      </header>
      <section className="rg-panel rg-stack" aria-labelledby="post-label">
        <h2 id="post-label">Choose a post</h2>
        <label className="rg-field">
          Post
          <select
            disabled={!exam.posts.length}
            value={post}
            onChange={(event) => setPost(event.target.value)}
          >
            {!exam.posts.length && (
              <option value="">General requirements</option>
            )}
            {exam.posts.map(({ code, title }) => (
              <option key={code} value={code}>
                {title}
              </option>
            ))}
          </select>
        </label>
        <div className="rg-actions">
          <button
            className="rg-button"
            type="button"
            onClick={() => onStart(post)}
          >
            Start preflight
          </button>
          <button
            type="button"
            className="rg-button secondary"
            onClick={() => onSample(post)}
          >
            Try with sample applicant
          </button>
          <button
            className="rg-button secondary"
            type="button"
            onClick={() => onPrepare(post)}
          >
            Prepare documents
          </button>
        </div>
      </section>
      <Timeline key={exam.id + exam.version} exam={exam} />
      <section className="rg-panel rg-stack" aria-labelledby="evidence-title">
        <h2 id="evidence-title">Requirements and evidence</h2>
        {rules.map((rule) => (
          <RuleEvidence exam={exam} rule={rule} key={rule.id} />
        ))}
      </section>
    </article>
  );
}

type View = 'detail' | 'preflight' | 'report' | 'kit';
function readRoute() {
  const legacy = location.hash.match(
    /^#\/?exams?\/([^/?#]+)(?:\/(preflight|report))?$/u,
  );
  if (legacy && location.pathname === '/')
    history.replaceState(
      history.state,
      '',
      '/exams/' + legacy[1] + (legacy[2] ? '/' + legacy[2] : ''),
    );
  const match = /^\/exams\/([^/]+)(?:\/(preflight|report))?\/?$/u.exec(
    location.pathname,
  );
  let id = '';
  if (match)
    try {
      id = decodeURIComponent(match[1]);
    } catch {
      /* Show an invalid link below. */
    }
  const view: View =
    location.hash === '#prepare'
      ? 'kit'
      : match?.[2] === 'report'
        ? 'report'
        : match?.[2] === 'preflight'
          ? 'preflight'
          : 'detail';
  return {
    id,
    view,
    panel: location.hash,
    verify: location.pathname === '/how-we-verify',
    calendar: location.pathname === '/calendar',
    invalid: !id && location.pathname !== '/',
    post: history.state?.post as string | undefined,
    sample: history.state?.sample === true,
    summary: history.state?.summary as unknown,
    key: history.state?.key as string | undefined,
  };
}

export function App() {
  const navigation = useRef<HTMLDialogElement>(null);

  function closeNavigation() {
    navigation.current?.close();
  }

  const [route, setRoute] = useState(readRoute);
  const [loaded, setExam] = useState<Examination>();
  const [failure, setFailure] = useState('');
  const [attempt, retry] = useState(0);
  const [checked, setChecked] = useState<{
    exam: Examination;
    post: string;
    report: Report;
    key: string;
  }>();
  const { id, panel, view } = route;
  const exam = loaded && matchesRoute(loaded, id) ? loaded : undefined;
  const post =
    exam?.posts.find((p) => p.code === route.post)?.code ??
    exam?.posts[0]?.code ??
    '';
  const session =
    exam && view !== 'detail' ? { post, kit: view === 'kit' } : undefined;
  const restored = useMemo(
    () =>
      exam && view === 'report'
        ? restoreSummary(exam, post, route.summary)
        : undefined,
    [exam, post, route.summary, view],
  );
  const report =
    checked?.exam === exam &&
    checked?.post === post &&
    checked?.key === route.key
      ? checked?.report
      : undefined;

  useEffect(() => {
    function sync() {
      setRoute(readRoute());
    }
    window.addEventListener('popstate', sync);
    window.addEventListener('hashchange', sync);
    return () => {
      window.removeEventListener('popstate', sync);
      window.removeEventListener('hashchange', sync);
    };
  }, []);
  useEffect(() => {
    setFailure('');
    if (!id) {
      setExam(undefined);
      setChecked(undefined);
      return;
    }
    if (exam) {
      if (id !== exam.slug && exam.slug) {
        const suffix =
          view === 'report' || view === 'preflight' ? '/' + view : '';
        history.replaceState(
          history.state,
          '',
          examPath(exam) + suffix + location.search + location.hash,
        );
        setRoute(readRoute());
      }
      return;
    }
    const controller = new AbortController();
    const { signal } = controller;
    async function restore() {
      const archived = examinations.find((item) => matchesRoute(item, id));
      if (archived) {
        setExam(archived);
        return;
      }
      try {
        const found = (await loadPublished(signal)).find((item) =>
          matchesRoute(item, id),
        );
        if (!found) {
          if (!signal.aborted) setFailure('This examination is unavailable.');
          return;
        }
        const evidenceSources = await resolveEvidence(found, signal);
        if (!signal.aborted) setExam({ ...found, evidenceSources });
      } catch {
        if (!signal.aborted) setFailure('Could not load the examination.');
      }
    }
    void restore();
    return () => controller.abort();
  }, [id, exam, attempt]);

  function go(
    target?: Examination,
    screen: View = 'detail',
    chosen?: string,
    key?: string,
    result?: Report,
    sample = false,
    runOnce = false,
  ) {
    const path = target ? examPath(target) : '/';
    const suffix =
      screen === 'kit' ? '#prepare' : screen === 'detail' ? '' : '/' + screen;
    const next = path + suffix;
    const method =
      next === location.pathname + location.hash ? 'replaceState' : 'pushState';
    history[method](
      {
        sample,
        runOnce,
        post: chosen,
        key,
        summary:
          target && result
            ? historySummary(target, chosen ?? '', result)
            : undefined,
      },
      '',
      next,
    );
    setExam(target);
    setRoute(readRoute());
    window.scrollTo(0, 0);
  }
  function catalog() {
    setChecked(undefined);
    go();
  }
  return (
    <>
      <a className="rg-skip screen-only" href="#main-content">
        Skip to content
      </a>
      <header className="rg-topbar screen-only">
        <div className="rg-wrap rg-row">
          <button type="button" className="rg-brand" onClick={catalog}>
            <span className="brand-mark" aria-hidden="true">
              ✓
            </span>
            RejectionGuard
          </button>
          <button
            type="button"
            className="rg-button secondary"
            aria-haspopup="dialog"
            aria-controls="rg-navigation"
            onClick={() => navigation.current?.showModal()}
          >
            <span aria-hidden="true">☰</span> Menu
          </button>
        </div>
        <dialog
          className="rg-nav-drawer"
          id="rg-navigation"
          aria-labelledby="rg-navigation-title"
          ref={navigation}
          onClick={(event) => {
            if (event.target === event.currentTarget) closeNavigation();
          }}
        >
          <div className="rg-nav-content">
            <div className="rg-row rg-nav-heading">
              <h2 id="rg-navigation-title">Menu</h2>
              <button
                type="button"
                className="rg-button secondary"
                aria-label="Close menu"
                onClick={closeNavigation}
              >
                <span aria-hidden="true">×</span>
              </button>
            </div>
            <nav className="rg-nav-links" aria-label="Main navigation">
              <button
                type="button"
                onClick={() => {
                  closeNavigation();
                  catalog();
                }}
              >
                Examinations
              </button>
              <a href="/how-we-verify">How we verify</a>
              <a href="/calendar">Exam calendar</a>
              <a href="#alerts" onClick={closeNavigation}>
                Eligibility and alerts
              </a>
              <a href="#vault" onClick={closeNavigation}>
                Document vault
              </a>
            </nav>
          </div>
        </dialog>
      </header>
      <main className="rg-wrap rg-main" id="main-content">
        {route.sample && exam && (
          <aside className="rg-note" role="status">
            <strong>Sample applicant · Synthetic data</strong> — For practice
            only. No personal profile was used.{' '}
            <button
              className="rg-link"
              onClick={() => {
                setChecked(undefined);
                go(exam, 'preflight', post);
              }}
            >
              Start with a blank form
            </button>
          </aside>
        )}
        {panel === '#vault' ? (
          <Vault />
        ) : panel === '#alerts' ? (
          <AlertPanel />
        ) : route.verify ? (
          <Verify />
        ) : route.calendar ? (
          <Calendar />
        ) : route.invalid || (id && !exam) ? (
          <section className="rg-panel rg-stack">
            <h1>
              {route.invalid
                ? 'Invalid examination link'
                : failure || 'Loading examination…'}
            </h1>
            {failure && (
              <button className="rg-button" onClick={() => retry(attempt + 1)}>
                Retry
              </button>
            )}
            <button className="rg-link" onClick={catalog}>
              All examinations
            </button>
          </section>
        ) : exam && view === 'report' && !report && restored ? (
          <ReportView
            exam={exam}
            post={post}
            report={restored}
            restored
            onRecheck={() => go(exam, 'preflight', post)}
            onPrepare={() =>
              go(exam, 'kit', post, undefined, undefined, route.sample)
            }
          />
        ) : exam && view === 'report' && !report ? (
          <section className="rg-panel rg-stack">
            <h1>Preflight report</h1>
            <h2>{exam.title}</h2>
            <p>
              No matching results are available for this notice in this tab. Run
              preflight to create a new report.
            </p>
            <button
              className="rg-button"
              onClick={() => go(exam, 'preflight', post)}
            >
              Start preflight
            </button>
            <button
              className="rg-link"
              onClick={() => go(exam, 'detail', post)}
            >
              Examination details
            </button>
          </section>
        ) : exam && session?.kit ? (
          <ExamReady
            key={exam.id + ':' + exam.version}
            exam={exam}
            post={session.post}
            preflight={
              checked?.exam === exam && checked.post === session.post
                ? checked.report
                : undefined
            }
            onBack={() => go(exam, 'detail', post)}
            onUpdate={(next) => {
              setExam(next);
              setChecked(undefined);
              if (
                session.post &&
                !next.posts.some(({ code }) => code === session.post)
              )
                go(next);
            }}
          />
        ) : exam && session ? (
          <Preflight
            exam={exam}
            key={JSON.stringify([exam.id, exam.version, post, route.sample])}
            sample={route.sample}
            autoRun={
              route.sample &&
              view === 'preflight' &&
              history.state?.runOnce === true
            }
            post={post}
            report={view === 'report' ? report : undefined}
            onExit={() => go(exam, 'detail', post)}
            onReport={(value) => {
              if (value) {
                const key = crypto.randomUUID();
                setChecked({ exam, post, report: value, key });
                go(exam, 'report', post, key, value, route.sample);
              } else {
                setChecked(undefined);
                go(exam, 'preflight', post, undefined, undefined, route.sample);
              }
            }}
            onPrepare={() =>
              go(exam, 'kit', post, undefined, undefined, route.sample)
            }
          />
        ) : exam ? (
          <ExaminationDetail
            exam={exam}
            initialPost={post}
            onBack={catalog}
            onSample={(post) => {
              setChecked(undefined);
              go(exam, 'preflight', post, undefined, undefined, true, true);
            }}
            onStart={(post) => {
              setChecked(undefined);
              history.replaceState({ post }, '', location.href);
              go(exam, 'preflight', post);
            }}
            onPrepare={(post) => go(exam, 'kit', post)}
          />
        ) : (
          <Catalog onOpen={(item) => go(item)} />
        )}
      </main>
    </>
  );
}
