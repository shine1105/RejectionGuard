import { useEffect, useState } from 'react';
import {
  describeFile,
  listOriginals,
  openOriginal,
  type Original,
  type VaultKeys,
} from '../local/vault';
import { Preview, VaultGate } from '../local/VaultPanel';
import { EvidenceCard, type Report } from '../preflight/Preflight';
import type { Examination } from '../preflight/catalog';
import { loadPublished, resolveEvidence } from '../preflight/published';
import {
  linkedCertificateStatus,
  preparationPlan,
  type Requirement,
} from './plan';
import { prepareOriginal, type Preparation } from './prepare';
import { downloadLocal, makeZip } from './zip';

type Item = {
  original?: Original;
  result?: Preparation;
  approved: boolean;
  selected: boolean;
};
const empty: Item = { approved: false, selected: false };
const message = (error: unknown) =>
  error instanceof Error
    ? error.message
    : 'This operation could not be completed.';

function ChecklistItem({
  requirement,
  ordinal,
  exam,
  item,
  update,
  records,
  keys,
  signal,
  outdated,
  certificateCheck,
}: {
  requirement: Requirement;
  ordinal: number;
  exam: Examination;
  item: Item;
  update: (item: Item) => void;
  records: Awaited<ReturnType<typeof listOriginals>>;
  keys?: VaultKeys;
  signal?: AbortSignal;
  outdated: boolean;
  certificateCheck?: 'PASS' | 'REVIEW' | 'FAIL';
}) {
  const [sessionFile, setSessionFile] = useState<File>();
  const [savedId, setSavedId] = useState('');
  const [rotation, setRotation] = useState<0 | 90 | 180 | 270>(0);
  const [crop, setCrop] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const options = records.filter(
    ({ original }) => original.kind === requirement.constraints.kind,
  );
  const output = item.result?.output;
  const canDownload =
    !outdated &&
    (!certificateCheck || certificateCheck === 'PASS') &&
    item.result?.status === 'PASS' &&
    item.approved &&
    output;
  const status =
    outdated && item.result
      ? 'OUTDATED'
      : certificateCheck === 'FAIL' || item.result?.status === 'FAIL'
        ? 'FAIL'
        : certificateCheck === 'REVIEW'
          ? 'REVIEW'
          : item.result?.status === 'PASS' && !item.approved
            ? 'REVIEW'
            : (item.result?.status ?? 'MISSING');

  async function prepare() {
    setBusy(true);
    setError('');
    update(empty);
    try {
      const input = sessionFile
        ? {
            file: sessionFile,
            original: await describeFile(
              sessionFile,
              requirement.constraints.kind,
            ),
          }
        : keys && savedId
          ? await openOriginal(keys, savedId)
          : undefined;
      if (!input) return;
      signal?.throwIfAborted();
      const result = await prepareOriginal(
        requirement,
        input.original,
        input.file,
        { ordinal, rotation, crop },
      );
      signal?.throwIfAborted();
      update({
        original: input.original,
        result,
        approved: false,
        selected: false,
      });
    } catch (error) {
      if (!signal?.aborted) setError(message(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <article className="rg-panel rg-stack">
      <div className="rg-row">
        <h3>{requirement.title}</h3>
        <strong>
          {requirement.constraints.liveCapture ? 'REVIEW' : status}
        </strong>
      </div>
      <details>
        <summary>Official evidence</summary>
        <EvidenceCard exam={exam} evidence={requirement.evidence} />
      </details>
      {requirement.constraints.liveCapture ? (
        <p>
          Complete live capture on the official portal. This step cannot use a
          saved photograph.
        </p>
      ) : (
        <>
          {options.length > 0 && (
            <label className="rg-field">
              Saved original for {requirement.title}
              <select
                value={savedId}
                disabled={busy || Boolean(sessionFile) || outdated}
                onChange={(event) => {
                  setSavedId(event.target.value);
                  update(empty);
                }}
              >
                <option value="">Choose an original</option>
                {options.map(({ id, original }) => (
                  <option value={id} key={id}>
                    {original.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="rg-field">
            Session file for {requirement.title}
            <input
              type="file"
              accept=".pdf,image/png,image/jpeg,image/webp"
              disabled={busy || outdated}
              onChange={(event) => {
                setSessionFile(event.target.files?.[0]);
                update(empty);
              }}
            />
          </label>
          {['photo', 'signature', 'thumb'].includes(
            requirement.constraints.kind,
          ) && (
            <>
              <label className="rg-field">
                Rotation for {requirement.title}
                <select
                  disabled={busy || outdated}
                  value={rotation}
                  onChange={(event) => {
                    setRotation(Number(event.target.value) as typeof rotation);
                    update(empty);
                  }}
                >
                  {[0, 90, 180, 270].map((angle) => (
                    <option value={angle} key={angle}>
                      {angle}°
                    </option>
                  ))}
                </select>
              </label>
              {requirement.constraints.allowCrop && (
                <label className="rg-checkline">
                  <input
                    type="checkbox"
                    checked={crop}
                    disabled={busy || outdated}
                    onChange={(event) => {
                      setCrop(event.target.checked);
                      update(empty);
                    }}
                  />{' '}
                  Allow centered cropping
                </label>
              )}
            </>
          )}
          <button
            className="rg-button secondary self-start"
            type="button"
            disabled={busy || outdated || (!sessionFile && !savedId)}
            onClick={() => void prepare()}
          >
            Prepare {requirement.title}
          </button>
        </>
      )}
      {certificateCheck && (
        <p>
          Linked certificate preflight · {certificateCheck}. Confirm the
          prepared file is the certificate checked in preflight.
        </p>
      )}
      {error && <p role="alert">{error}</p>}
      {item.result?.notes.map((note, index) => (
        <p key={index}>{note}</p>
      ))}
      {output && !outdated && (
        <>
          <p>
            {output.name} · {output.measured.bytes} bytes
            {output.measured.width
              ? ' · ' +
                output.measured.width +
                ' × ' +
                output.measured.height +
                ' pixels'
              : ''}
          </p>
          <details>
            <summary>Preview prepared file</summary>
            <Preview
              file={
                new File([output.blob], output.name, {
                  type: output.measured.mime,
                })
              }
              mime={output.measured.mime}
            />
          </details>
          {item.result?.status === 'PASS' && (
            <label className="rg-checkline">
              <input
                type="checkbox"
                checked={item.approved}
                onChange={(event) =>
                  update({
                    ...item,
                    approved: event.target.checked,
                    selected: false,
                  })
                }
              />{' '}
              I checked the prepared file for legibility and correct content.
            </label>
          )}
          {canDownload && (
            <>
              <label className="rg-checkline">
                <input
                  type="checkbox"
                  checked={item.selected}
                  onChange={(event) =>
                    update({ ...item, selected: event.target.checked })
                  }
                />{' '}
                Include {output.name} in ZIP
              </label>
              <button
                type="button"
                className="rg-button secondary self-start"
                onClick={() => downloadLocal(output.blob, output.name)}
              >
                Download {output.name}
              </button>
            </>
          )}
        </>
      )}
    </article>
  );
}

function Workspace({
  exam,
  post,
  preflight,
  keys,
  signal,
  outdated,
}: {
  exam: Examination;
  post: string;
  preflight?: Report;
  keys?: VaultKeys;
  signal?: AbortSignal;
  outdated: ReadonlySet<string>;
}) {
  const plan = preparationPlan(exam.rules, post);
  const certificateStatus = (requirement: Requirement) =>
    linkedCertificateStatus(requirement, exam.rules, post, preflight?.results);

  const [items, setItems] = useState<Record<string, Item>>({});
  const [records, setRecords] = useState<
    Awaited<ReturnType<typeof listOriginals>>
  >([]);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!keys) return;
    let active = true;
    void listOriginals(keys).then(
      (values) => {
        if (active) setRecords(values);
      },
      (error) => {
        if (active) setError(message(error));
      },
    );
    return () => {
      active = false;
    };
  }, [keys]);

  const documents = plan.requirements.map((requirement) => {
    const item = items[requirement.id];
    const output = item?.result?.output;
    const certificate = certificateStatus(requirement);
    const status = outdated.has(requirement.id)
      ? 'OUTDATED'
      : certificate === 'FAIL' || item?.result?.status === 'FAIL'
        ? 'FAIL'
        : certificate === 'REVIEW' ||
            requirement.constraints.liveCapture ||
            (item?.result?.status === 'PASS' && !item.approved)
          ? 'REVIEW'
          : (item?.result?.status ?? 'MISSING');
    return {
      ruleId: requirement.id,
      title: requirement.title,
      evidence: requirement.evidence,
      kind: requirement.constraints.kind,
      status,
      certificateStatus: certificate,
      originalSha256: item?.original?.hash,
      preparedSha256: output?.hash,
      outputName: output?.name,
      measurements: output?.measured,
      notes: item?.result?.notes,
      selected: Boolean(item?.selected && output && status === 'PASS'),
    };
  });
  const complete =
    documents.length > 0 &&
    documents.every(({ status }) => status === 'PASS') &&
    !plan.manual.length;
  const selected = documents.filter(({ selected }) => selected);
  const manifest = () =>
    new Blob(
      [
        JSON.stringify(
          {
            examId: exam.id,
            post,
            ruleVersion: exam.version ?? 'archived',
            documentChecksComplete: complete,
            coverageConfirmed: exam.requirementsComplete,
            documents,
            manual: plan.manual,
          },
          null,
          2,
        ),
      ],
      { type: 'application/json' },
    );

  const report = () =>
    new Blob(
      [
        JSON.stringify(
          {
            examId: exam.id,
            post,
            ruleVersion: exam.version ?? 'archived',
            status: preflight?.status ?? 'NOT_RUN',
            summary: preflight?.summary,
            results: preflight?.results ?? [],
            coverageConfirmed: exam.requirementsComplete,
          },
          null,
          2,
        ),
      ],
      { type: 'application/json' },
    );

  const checklist = () =>
    new Blob(
      [
        [
          exam.title,
          'Post ' + (post || 'general requirements'),
          'Rule version ' + (exam.version ?? 'archived'),
          exam.requirementsComplete
            ? 'Reviewed coverage confirmed.'
            : 'Read the full notice and check any remaining requirements yourself.',
          ...documents.map(
            ({ title, status, evidence, outputName }) =>
              status +
              ' · ' +
              title +
              ' · source ' +
              evidence.sourceDocumentId +
              ', page ' +
              evidence.page +
              (outputName ? ' · ' + outputName : ''),
          ),
          ...plan.manual.map(
            ({ title, evidence }) =>
              'REVIEW · ' +
              title +
              ' · source ' +
              evidence.sourceDocumentId +
              ', page ' +
              evidence.page,
          ),
        ].join('\n') + '\n',
      ],
      { type: 'text/plain' },
    );

  async function zip() {
    setError('');
    try {
      const entries = selected.map(({ ruleId }) => {
        const output = items[ruleId].result?.output;
        if (!output) throw new Error('A selected file is unavailable.');
        return { name: output.name, blob: output.blob };
      });
      const archive = await makeZip([
        ...entries,
        { name: 'preparation-manifest.json', blob: manifest() },
        { name: 'preflight-report.json', blob: report() },
        { name: 'document-checklist.txt', blob: checklist() },
      ]);
      signal?.throwIfAborted();
      downloadLocal(archive, 'examready-kit.zip');
    } catch (error) {
      if (!signal?.aborted) setError(message(error));
    }
  }

  return (
    <div className="rg-stack">
      <section className="rg-panel rg-stack">
        <h2>Preparation report</h2>
        <p>
          {preflight
            ? 'Application preflight · ' + preflight.status
            : 'Application preflight has not been run for this version.'}
        </p>
        <p>
          {complete
            ? 'The listed document checks are complete.'
            : 'Some document checks are missing or unresolved.'}
        </p>
        {!exam.requirementsComplete && (
          <p>
            Some requirements need a manual check. Compare your documents with
            the full notice and run preflight before submitting.
          </p>
        )}
        <p>
          {documents.filter(({ status }) => status === 'PASS').length} of{' '}
          {documents.length} prepared documents confirmed.
        </p>
        <div className="rg-actions">
          <button
            type="button"
            className="rg-button secondary"
            onClick={() =>
              downloadLocal(manifest(), 'preparation-manifest.json')
            }
          >
            Download manifest
          </button>
          <button
            type="button"
            className="rg-button secondary"
            onClick={() => downloadLocal(report(), 'preflight-report.json')}
          >
            Download preflight report
          </button>
          <button
            type="button"
            className="rg-button secondary"
            disabled={!selected.length}
            onClick={() => void zip()}
          >
            Download selected ZIP
          </button>
          <button
            type="button"
            className="rg-button secondary"
            onClick={() => window.print()}
          >
            Print report
          </button>
        </div>
        {error && <p role="alert">{error}</p>}
      </section>
      <h2>Document checklist</h2>
      {!plan.requirements.length && (
        <p>
          No approved machine-readable document requirements are available for
          this post.
        </p>
      )}
      {plan.requirements.map((requirement, index) => (
        <ChecklistItem
          key={requirement.id}
          requirement={requirement}
          ordinal={index + 1}
          exam={exam}
          item={items[requirement.id] ?? empty}
          records={records}
          keys={keys}
          signal={signal}
          outdated={outdated.has(requirement.id)}
          certificateCheck={certificateStatus(requirement)}
          update={(item) =>
            setItems((previous) => ({ ...previous, [requirement.id]: item }))
          }
        />
      ))}
      {plan.manual.map(({ title, evidence }, index) => (
        <article key={index} className="rg-panel rg-stack">
          <h3>{title}</h3>
          <p>REVIEW · Check this requirement manually.</p>
          <EvidenceCard exam={exam} evidence={evidence} />
        </article>
      ))}
    </div>
  );
}

export function ExamReady({
  exam,
  post,
  preflight,
  onBack,
  onUpdate,
}: {
  exam: Examination;
  post: string;
  preflight?: Report;
  onBack: () => void;
  onUpdate: (next: Examination) => void;
}) {
  const [vault, setVault] = useState(false);
  const [latest, setLatest] = useState<Examination>();
  const [versionNote, setVersionNote] = useState('');
  const [busy, setBusy] = useState(false);
  const current = preparationPlan(exam.rules, post).requirements;
  const revised = latest && preparationPlan(latest.rules, post).requirements;
  const removedPost =
    latest && post && !latest.posts.some(({ code }) => code === post);
  const outdated = new Set(
    revised
      ? current
          .filter(
            (rule) =>
              removedPost ||
              !revised.some(
                (updated) => JSON.stringify(updated) === JSON.stringify(rule),
              ),
          )
          .map(({ id }) => id)
      : [],
  );

  async function checkVersion() {
    setBusy(true);
    setVersionNote('');
    try {
      const signal = AbortSignal.timeout(20_000);
      const exams = await loadPublished(signal);
      const next = exams.find(({ id }) => id === exam.id);
      if (
        !next ||
        next.version === undefined ||
        next.version < (exam.version ?? 0)
      )
        throw new Error('The current publication could not be confirmed.');
      if (next.version > (exam.version ?? 0)) {
        setLatest(next);
        const evidenceSources = await resolveEvidence(next, signal);
        setLatest({ ...next, evidenceSources });
        setVersionNote(
          'A newer publication is available. Affected files are marked OUTDATED.',
        );
      } else {
        setLatest(undefined);
        setVersionNote(
          'This is the latest published version returned by the catalog.',
        );
      }
    } catch (error) {
      setVersionNote(message(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="rg-stack">
      <button
        className="rg-link self-start screen-only"
        type="button"
        onClick={onBack}
      >
        ← Examination details
      </button>
      <header>
        <h1>ExamReady Kit</h1>
        <p>
          {exam.title} ·{' '}
          {exam.posts.find(({ code }) => code === post)?.title ??
            'General requirements'}{' '}
          ·{' '}
          {exam.version === undefined
            ? 'Archived notice'
            : 'Version ' + exam.version}
        </p>
      </header>
      <div className="rg-actions screen-only">
        <button
          className="rg-button secondary"
          type="button"
          onClick={() => setVault(!vault)}
        >
          {vault ? 'Use session files only' : 'Use saved originals'}
        </button>
        {exam.version !== undefined && (
          <button
            className="rg-button secondary"
            type="button"
            disabled={busy}
            onClick={() => void checkVersion()}
          >
            Check for revised rules
          </button>
        )}
        {latest && (
          <button
            className="rg-button secondary"
            type="button"
            disabled={busy}
            onClick={() => onUpdate(latest)}
          >
            Open version {latest.version} to regenerate
          </button>
        )}
      </div>
      {versionNote && <p role="status">{versionNote}</p>}
      {vault ? (
        <VaultGate>
          {(keys, signal) => (
            <Workspace
              exam={exam}
              post={post}
              preflight={preflight}
              keys={keys}
              signal={signal}
              outdated={outdated}
            />
          )}
        </VaultGate>
      ) : (
        <Workspace
          exam={exam}
          post={post}
          preflight={preflight}
          outdated={outdated}
        />
      )}
    </section>
  );
}
