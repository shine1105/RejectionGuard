import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import {
  educationLevels,
  validateApplication,
  type Applicant,
} from '@rejectionguard/validation-engine';
import type { DocumentFields } from '@rejectionguard/doc-reader';
import { inspectImage, type Picture } from '@rejectionguard/image-checker';
import type { Evidence, Rule } from '@rejectionguard/rule-schema';
import { DocumentReader } from '../local/LocalTools';
import {
  displayDate,
  pageLink,
  ruleSummary,
  ruleTitle,
  type Examination,
} from './catalog';

import { PublishedForm } from './PublishedForm';

const steps = ['Applicant profile', 'Documents', 'Application images'] as const;

type Profile = {
  name: string;
  dateOfBirth: string;
  category: string;
  qualification: string;
  degreeName: string;
  completedOn: string;
  recordsConfirmed: boolean;
};

const emptyProfile: Profile = {
  name: '',
  dateOfBirth: '',
  category: '',
  qualification: '',
  degreeName: '',
  completedOn: '',
  recordsConfirmed: false,
};
export function EvidenceCard({
  exam,
  evidence,
}: {
  exam: Examination;
  evidence: Evidence;
}) {
  const href = pageLink(exam, evidence);
  const sourceTitle = exam.evidenceSources?.get(
    evidence.sourceDocumentId,
  )?.title;
  return (
    <div className="rg-evidence">
      <p className="rg-meta">
        Page {evidence.page}
        {evidence.section && ` · ${evidence.section}`}
      </p>
      {sourceTitle && <p>{sourceTitle}</p>}
      <blockquote>“{evidence.quote}”</blockquote>
      {href && (
        <a
          className="rg-link screen-only"
          href={href}
          target="_blank"
          rel="noreferrer"
        >
          Open official PDF at page {evidence.page}
        </a>
      )}
      {!href && (
        <p>Source link unavailable. Check the latest official notice.</p>
      )}
      {href && <span className="print-only rg-print-url">{href}</span>}
    </div>
  );
}

export function RuleEvidence({
  exam,
  rule,
}: {
  exam: Examination;
  rule: Rule;
}) {
  return (
    <details className="rg-rule">
      <summary>
        {ruleTitle(rule)}{' '}
        <span className="rg-meta">Page {rule.evidence.page}</span>
      </summary>
      <p>{ruleSummary(rule)}</p>
      <EvidenceCard exam={exam} evidence={rule.evidence} />
    </details>
  );
}

function ProfileForm({
  profile,
  onChange,
}: {
  profile: Profile;
  onChange: (profile: Profile) => void;
}) {
  function edit(
    key: Exclude<keyof Profile, 'recordsConfirmed'>,
    value: string,
  ) {
    onChange({ ...profile, [key]: value, recordsConfirmed: false });
  }
  return (
    <div className="rg-fields">
      <label>
        Application name
        <input
          autoComplete="off"
          maxLength={100}
          value={profile.name}
          onChange={(event) => edit('name', event.target.value)}
        />
      </label>
      <label>
        Application date of birth
        <input
          type="date"
          value={profile.dateOfBirth}
          onChange={(event) => edit('dateOfBirth', event.target.value)}
        />
      </label>
      <label>
        Reservation category
        <select
          value={profile.category}
          onChange={(event) => edit('category', event.target.value)}
        >
          <option value="">Choose category</option>
          <option value="ur">Unreserved</option>
          <option value="obc">OBC</option>
          <option value="sc">SC</option>
          <option value="st">ST</option>
          <option value="ews">EWS</option>
          <option value="other">Other or additional relaxation</option>
        </select>
      </label>
      <label>
        Highest relevant qualification
        <select
          value={profile.qualification}
          onChange={(event) => edit('qualification', event.target.value)}
        >
          <option value="">Choose qualification</option>
          {Object.entries(educationLevels).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <label className="rg-field">
        Degree name (optional)
        <input
          maxLength={256}
          value={profile.degreeName}
          onChange={(event) => edit('degreeName', event.target.value)}
        />
      </label>
      <label className="rg-field">
        Qualification completion date
        <input
          type="date"
          value={profile.completedOn}
          onChange={(event) => edit('completedOn', event.target.value)}
        />
      </label>
      <label className="rg-checkline">
        <input
          type="checkbox"
          checked={profile.recordsConfirmed}
          onChange={(event) =>
            onChange({ ...profile, recordsConfirmed: event.target.checked })
          }
        />
        I checked these details against the application and my records.
      </label>
    </div>
  );
}

function DocumentsStep({
  record,
  onConfirm,
}: {
  record?: DocumentFields;
  onConfirm: (record?: DocumentFields) => void;
}) {
  const [date, setDate] = useState(record?.dateOfBirth ?? '');
  const [name, setName] = useState(record?.name ?? '');
  const [verified, setVerified] = useState(false);
  return (
    <div className="rg-stack">
      <p>
        Compare your application date of birth with your matriculation
        certificate.
      </p>
      {record && (
        <div className="rg-note">
          Confirmed matriculation date of birth:{' '}
          <strong>
            {record.dateOfBirth ? displayDate(record.dateOfBirth) : 'missing'}
          </strong>{' '}
          <button
            type="button"
            className="rg-link"
            onClick={() => onConfirm(undefined)}
          >
            Clear confirmed document
          </button>
        </div>
      )}
      <details className="rg-rule">
        <summary>Read the matriculation certificate with OCR</summary>
        <DocumentReader
          onConfirm={(fields) => {
            onConfirm(fields);
            setDate(fields.dateOfBirth ?? '');
            setName(fields.name ?? '');
            setVerified(false);
          }}
        />
      </details>
      <form
        className="rg-stack"
        onSubmit={(event) => {
          event.preventDefault();
          if ((date || name.trim()) && verified)
            onConfirm({
              dateOfBirth: date || undefined,
              name: name.trim() || undefined,
            });
        }}
      >
        <label className="rg-field">
          Matriculation name
          <input
            autoComplete="off"
            maxLength={100}
            value={name}
            onChange={(event) => {
              setName(event.target.value);
              setVerified(false);
            }}
          />
        </label>
        <label className="rg-field">
          Matriculation date of birth
          <input
            type="date"
            value={date}
            onChange={(event) => {
              setDate(event.target.value);
              setVerified(false);
            }}
          />
        </label>
        <label className="rg-checkline">
          <input
            type="checkbox"
            checked={verified}
            onChange={(event) => setVerified(event.target.checked)}
          />
          I checked these details on the original certificate.
        </label>
        <div>
          <button
            type="submit"
            className="rg-button secondary"
            disabled={(!date && !name.trim()) || !verified}
          >
            Use confirmed certificate details
          </button>
        </div>
      </form>
    </div>
  );
}

function SignatureStep({
  signature,
  onChange,
  showArchivedPhotoNote,
}: {
  signature?: Picture;
  showArchivedPhotoNote: boolean;
  onChange: (image?: Picture) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const request = useRef(0);
  useEffect(
    () => () => {
      request.current++;
    },
    [],
  );

  async function select(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    const token = ++request.current;
    setError('');
    onChange(undefined);
    setBusy(Boolean(file));
    if (!file) return;
    try {
      const picture = await inspectImage(file);
      if (request.current === token) onChange(picture);
    } catch {
      if (request.current === token)
        setError('Choose a readable JPEG, PNG or WebP signature.');
    } finally {
      if (request.current === token) setBusy(false);
    }
  }

  return (
    <div className="rg-stack">
      {showArchivedPhotoNote && (
        <div className="rg-note">
          The original SSC notice requires a live photograph on its application
          portal. Review the official framing instructions.
        </div>
      )}
      <label className="rg-field">
        Scanned signature
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          onChange={(event) => void select(event)}
        />
      </label>
      {busy && <p role="status">Measuring signature…</p>}
      {error && <p role="alert">{error}</p>}
      {signature && (
        <p role="status">
          Measured signature · {signature.format.toUpperCase()} ·{' '}
          {(signature.bytes / 1024).toFixed(2)} KB · {signature.width} ×{' '}
          {signature.height} pixels
        </p>
      )}
      <p className="rg-meta">
        The size and format are checked locally. Check physical dimensions and
        legibility against the notice.
      </p>
    </div>
  );
}

export type Report = ReturnType<typeof validateApplication>;

// Browser back/forward can revisit a report. Discard ticks with its in-memory result.
const confirmedItems = new WeakMap<Report, Set<number>>();

export function ReportView({
  restored = false,
  exam,
  post,
  report,
  onRecheck,
  onPrepare,
}: {
  exam: Examination;
  post: string;
  restored?: boolean;
  report: Report;
  onRecheck: () => void;
  onPrepare: () => void;
}) {
  const [ticked, setTicked] = useState<Set<number>>(
    () => confirmedItems.get(report) ?? new Set(),
  );
  const checks = report.results.map((check, index) => ({
    check,
    index,
    rule: exam.rules.find((rule) => rule.id === check.ruleId),
  }));
  const manual = checks.filter(({ check }) => check.status === 'REVIEW');
  const automatic = checks.filter(({ check }) => check.status !== 'REVIEW');
  return (
    <section className="rg-report rg-stack" aria-labelledby="report-title">
      <header className="rg-panel rg-stack">
        <div className="rg-row">
          <h1 id="report-title" tabIndex={-1}>
            Preflight report
          </h1>
          <span className={`rg-status ${report.status.toLowerCase()}`}>
            {report.status}
          </span>
        </div>
        <p>
          {exam.title} · {post}
          {exam.version !== undefined && ` · Published version ${exam.version}`}
        </p>
        {restored && (
          <p className="rg-note">
            Restored summary from your last check. Entered values, files and
            checklist ticks were cleared. Run preflight again for current
            results.
          </p>
        )}
        <dl className="rg-counts">
          <div>
            <dt>Pass</dt>
            <dd>{report.summary.pass}</dd>
          </div>
          <div>
            <dt>Review</dt>
            <dd>{report.summary.review}</dd>
          </div>
          <div>
            <dt>Fail</dt>
            <dd>{report.summary.fail}</dd>
          </div>
        </dl>
        <p className="rg-meta">
          Use the official notice to verify requirements before submitting an
          application.
        </p>
        <div className="rg-actions screen-only">
          <button
            className="rg-button"
            type="button"
            onClick={() => window.print()}
          >
            Print or save PDF
          </button>
          <button
            className="rg-button secondary"
            type="button"
            onClick={onRecheck}
          >
            {restored ? 'Start preflight' : 'Edit and recheck'}
          </button>
          <button
            className="rg-button secondary"
            type="button"
            onClick={onPrepare}
          >
            Open ExamReady Kit
          </button>
        </div>
      </header>
      <div className="rg-stack" aria-label="Validation checks">
        {[
          { heading: 'Automatic checks', group: automatic, checklist: false },
          { heading: 'Confirm these yourself', group: manual, checklist: true },
        ].map(({ heading, group, checklist }) => (
          <section key={heading} className="rg-stack">
            <h2>{heading}</h2>
            {checklist && manual.length > 0 && (
              <p className="rg-note">
                Check each item against the official notice. Ticking a box
                records your progress here and leaves the result unchanged.{' '}
                {ticked.size} of {manual.length} confirmed.
              </p>
            )}
            {!group.length && (
              <p>
                {checklist
                  ? 'No items need confirmation.'
                  : 'No automatic results are available yet.'}
              </p>
            )}
            {group.map(({ check, index, rule }) => {
              const title =
                check.reasonCode?.startsWith('SERVICE_') &&
                check.reasonCode !== 'SERVICE_CONDITIONS'
                  ? 'Length of qualifying service'
                  : rule
                    ? ruleTitle(rule)
                    : check.reasonCode === 'POST_NOT_SELECTED'
                      ? 'Choose the post you are applying for'
                      : 'Read the full notice and any updates';
              return (
                <article className="rg-panel rg-result" key={index}>
                  <div className="rg-row">
                    <h3>
                      {checklist ? (
                        <label className="rg-checkline">
                          <input
                            type="checkbox"
                            checked={ticked.has(index)}
                            onChange={() => {
                              const next = new Set(ticked);
                              if (next.has(index)) next.delete(index);
                              else next.add(index);
                              confirmedItems.set(report, next);
                              setTicked(next);
                            }}
                          />
                          {title}
                        </label>
                      ) : (
                        title
                      )}
                    </h3>
                    <span className={`rg-status ${check.status.toLowerCase()}`}>
                      {check.status}
                    </span>
                  </div>
                  <p>{check.message}</p>

                  {check.fix && (
                    <p>
                      <strong>Next step</strong> {check.fix}
                    </p>
                  )}
                  {check.evidence && (
                    <EvidenceCard exam={exam} evidence={check.evidence} />
                  )}
                  {check.supportingEvidence?.map((evidence, evidenceIndex) => (
                    <EvidenceCard
                      key={evidenceIndex}
                      exam={exam}
                      evidence={evidence}
                    />
                  ))}
                </article>
              );
            })}
          </section>
        ))}
      </div>
    </section>
  );
}

export function Preflight({
  sample = false,
  autoRun = false,
  exam,
  post,
  onExit,
  report,
  onReport,
  onPrepare,
}: {
  exam: Examination;
  post: string;
  sample?: boolean;
  autoRun?: boolean;
  onExit: () => void;
  report?: Report;
  onReport: (report?: Report) => void;
  onPrepare: () => void;
}) {
  const [step, setStep] = useState(0);
  const [profile, setProfile] = useState(
    sample
      ? {
          ...emptyProfile,
          name: 'Mira Synthetic',
          dateOfBirth: '1995-01-02',
          qualification: 'bachelor',
          degreeName: 'B.Sc',
          category: 'ur',
          completedOn: '2017-05-30',
          recordsConfirmed: true,
        }
      : emptyProfile,
  );
  const [document, setDocument] = useState<DocumentFields>();
  const [signature, setSignature] = useState<Picture>();

  const [error, setError] = useState('');
  const heading = useRef<HTMLHeadingElement>(null);
  const postTitle =
    exam.posts.find(({ code }) => code === post)?.title ??
    (post || 'General requirements');

  useEffect(() => {
    if (report) window.document.getElementById('report-title')?.focus();
    else heading.current?.focus();
  }, [step, report]);

  const sampleForm = useRef<HTMLFormElement>(null);
  const runOnce = useRef(autoRun);
  useEffect(() => {
    if (!runOnce.current) return;
    runOnce.current = false;
    history.replaceState(
      { ...history.state, runOnce: false },
      '',
      location.href,
    );
    if (sampleForm.current) sampleForm.current.requestSubmit();
    else run();
  }, []);
  function run() {
    const useProfile = profile.recordsConfirmed;
    const dateOfBirth = useProfile
      ? profile.dateOfBirth || undefined
      : undefined;
    const name = useProfile ? profile.name.trim() || undefined : undefined;
    const applicant: Applicant = {
      dateOfBirth,
      categories:
        useProfile && profile.category && profile.category !== 'other'
          ? [profile.category]
          : [],
      qualifications:
        useProfile && profile.qualification
          ? [
              {
                level: profile.qualification,
                degreeName: profile.degreeName.trim() || undefined,
                completedOn: profile.completedOn || undefined,
              },
            ]
          : [],
      identity: {
        application: { confirmed: useProfile, fields: { dateOfBirth, name } },
        documents: document
          ? [
              {
                source: 'matriculation',
                confirmed: true,
                fields: {
                  dateOfBirth: document.dateOfBirth,
                  name: document.name,
                },
              },
            ]
          : [],
      },
      images: signature ? { signature } : undefined,
    };
    evaluate(applicant);
  }

  function evaluate(applicant: Applicant) {
    setError('');
    try {
      const result = validateApplication({
        applicant,
        rules: exam.rules,
        context: {
          postCode: post || undefined,
          now: new Date().toISOString(),
          requirementsComplete: exam.requirementsComplete,
        },
      });

      onReport(result);
    } catch {
      setError(
        'Check the profile and document dates before running preflight.',
      );
    }
  }

  if (exam.version !== undefined)
    return (
      <section className="rg-stack">
        <button
          className="rg-link self-start screen-only"
          type="button"
          onClick={onExit}
        >
          ← Examination details
        </button>
        {!report && (
          <header>
            <p className="rg-meta">
              {exam.code} · {postTitle} · Published version {exam.version}
            </p>
            <h1 ref={heading} tabIndex={-1}>
              Application preflight
            </h1>
          </header>
        )}
        <PublishedForm
          sample={sample}
          formRef={sampleForm}
          rules={exam.rules}
          post={post}
          hidden={Boolean(report)}
          onRun={evaluate}
        />
        {error && <p role="alert">{error}</p>}
        {report && (
          <ReportView
            onPrepare={onPrepare}
            exam={exam}
            post={postTitle}
            report={report}
            onRecheck={() => {
              onReport();
            }}
          />
        )}
      </section>
    );

  if (report)
    return (
      <>
        <button
          className="rg-link screen-only mb-4"
          type="button"
          onClick={onExit}
        >
          ← Examination details
        </button>
        <ReportView
          onPrepare={onPrepare}
          exam={exam}
          post={postTitle}
          report={report}
          onRecheck={() => {
            onReport();
            setStep(0);
          }}
        />
      </>
    );

  return (
    <section className="rg-stack">
      <button className="rg-link self-start" type="button" onClick={onExit}>
        ← Examination details
      </button>
      <header>
        <p className="rg-meta">
          {exam.code} · {postTitle}
        </p>
        <h1>Application preflight</h1>
      </header>
      <ol className="rg-steps" aria-label="Preflight progress">
        {steps.map((title, index) => (
          <li key={title} aria-current={index === step ? 'step' : undefined}>
            {title}
          </li>
        ))}
      </ol>
      <div className="rg-panel rg-stack">
        <h2 ref={heading} tabIndex={-1}>
          {steps[step]}
        </h2>
        {step === 0 && <ProfileForm profile={profile} onChange={setProfile} />}
        {step === 1 && (
          <DocumentsStep record={document} onConfirm={setDocument} />
        )}
        {step === 2 && (
          <SignatureStep
            signature={signature}
            onChange={setSignature}
            showArchivedPhotoNote={exam.version === undefined}
          />
        )}
        {error && <p role="alert">{error}</p>}
        <div className="rg-actions">
          {step > 0 && (
            <button
              className="rg-button secondary"
              type="button"
              onClick={() => {
                setError('');
                setStep(step - 1);
              }}
            >
              Back
            </button>
          )}
          {step < steps.length - 1 ? (
            <button
              className="rg-button"
              type="button"
              onClick={() => setStep(step + 1)}
            >
              Continue
            </button>
          ) : (
            <button className="rg-button" type="button" onClick={run}>
              Run preflight
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
