import { useEffect, useState, type ReactNode } from 'react';
import {
  confirmDocumentFields,
  fieldLabels,
  type DocumentFields,
} from '@rejectionguard/doc-reader';
import { previewPdf, readDocument, type OcrLanguage } from './runtime';
import {
  describeFile,
  deleteOriginal,
  kinds,
  listOriginals,
  openOriginal,
  saveOriginal,
  unlockVault,
  vaultExists,
  type DocumentKind,
  type Original,
  type VaultKeys,
} from './vault';

const idleMs = 5 * 60_000;
export const kindLabels: Record<DocumentKind, string> = {
  photo: 'Photograph',
  signature: 'Signature',
  thumb: 'Thumb impression',
  certificate: 'Educational certificate',
  other: 'Other application document',
  identity: 'Sensitive identity document',
};
const fieldNames = Object.keys(fieldLabels) as (keyof DocumentFields)[];
const errorText = (error: unknown) =>
  error instanceof Error
    ? error.message
    : 'The browser could not complete this operation.';

export function VaultGate({
  children,
}: {
  children: (keys: VaultKeys, signal: AbortSignal) => ReactNode;
}) {
  const [exists, setExists] = useState<boolean>();
  const [session, setSession] = useState<{
    keys: VaultKeys;
    lifetime: AbortController;
  }>();
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    void vaultExists().then(
      (value) => {
        if (active) setExists(value);
      },
      (failure) => {
        if (active) setError(errorText(failure));
      },
    );
    return () => {
      active = false;
    };
  }, []);
  useEffect(() => {
    if (!session) return;
    let last = Date.now();
    function lockIfExpired() {
      if (Date.now() - last >= idleMs) setSession(undefined);
    }
    function activity() {
      if (Date.now() - last >= idleMs) {
        setSession(undefined);
        return;
      }
      last = Date.now();
    }
    const timer = window.setInterval(lockIfExpired, 1_000);
    window.addEventListener('pointerdown', activity);
    window.addEventListener('keydown', activity);
    document.addEventListener('visibilitychange', lockIfExpired);
    return () => {
      clearInterval(timer);
      window.removeEventListener('pointerdown', activity);
      window.removeEventListener('keydown', activity);
      document.removeEventListener('visibilitychange', lockIfExpired);
      session.lifetime.abort();
    };
  }, [session]);

  async function unlock() {
    const value = password;
    setPassword('');
    setError('');
    setBusy(true);
    try {
      const keys = await unlockVault(value, !exists);
      setExists(true);
      setSession({ keys, lifetime: new AbortController() });
    } catch (failure) {
      setError(errorText(failure));
      void vaultExists().then(setExists, () => undefined);
    } finally {
      setBusy(false);
    }
  }

  if (session)
    return (
      <section className="rg-stack">
        <button
          type="button"
          className="rg-button secondary self-start"
          onClick={() => setSession(undefined)}
        >
          Lock vault
        </button>
        {children(session.keys, session.lifetime.signal)}
      </section>
    );
  return (
    <form
      className="rg-panel rg-stack"
      onSubmit={(event) => {
        event.preventDefault();
        void unlock();
      }}
    >
      <p>
        The vault locks after five minutes of inactivity or when you leave this
        page. Keep a copy of each original. A lost passphrase cannot be
        recovered.
      </p>
      <label className="rg-field">
        Vault passphrase
        <input
          type="password"
          autoComplete={exists ? 'current-password' : 'new-password'}
          minLength={12}
          maxLength={256}
          required
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
      </label>
      <button
        type="submit"
        className="rg-button self-start"
        disabled={exists === undefined || busy}
      >
        {exists ? 'Unlock vault' : 'Create vault'}
      </button>
      {error && <p role="alert">{error}</p>}
    </form>
  );
}

export function Preview({ file, mime }: { file: File; mime: string }) {
  const [url, setUrl] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    let objectUrl: string | undefined;
    void (
      mime === 'application/pdf' ? previewPdf(file) : Promise.resolve(file)
    ).then(
      (blob) => {
        if (!active) return;
        objectUrl = URL.createObjectURL(blob);
        setUrl(objectUrl);
      },
      (failure) => {
        if (active) setError(errorText(failure));
      },
    );
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [file, mime]);
  return url ? (
    <img
      className="max-h-96 max-w-full self-start"
      src={url}
      alt="Local document preview"
    />
  ) : (
    <p role="status">{error || 'Preparing local preview…'}</p>
  );
}

function VaultContents({
  keys,
  signal,
}: {
  keys: VaultKeys;
  signal: AbortSignal;
}) {
  const [records, setRecords] = useState<
    Awaited<ReturnType<typeof listOriginals>>
  >([]);
  const [file, setFile] = useState<File>();
  const [kind, setKind] = useState<DocumentKind | ''>('');
  const [draft, setDraft] = useState<Original>();
  const [fields, setFields] = useState<DocumentFields>();
  const [confirmed, setConfirmed] = useState(false);
  const [allowSave, setAllowSave] = useState(false);
  const [language, setLanguage] = useState<OcrLanguage>('eng');
  const [opened, setOpened] =
    useState<Awaited<ReturnType<typeof openOriginal>>>();
  const [remove, setRemove] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    listOriginals(keys).then(setRecords, (failure) =>
      setMessage(errorText(failure)),
    );
  }, [keys]);

  async function act(operation: () => Promise<void>) {
    setBusy(true);
    setMessage('');
    try {
      await operation();
    } catch (failure) {
      setMessage(errorText(failure));
    } finally {
      setBusy(false);
    }
  }

  function reset() {
    setDraft(undefined);
    setFields(undefined);
    setAllowSave(false);
    setConfirmed(false);
  }

  return (
    <div className="rg-stack">
      <section className="rg-panel rg-stack">
        <h2>Inspect an original</h2>
        <label className="rg-field">
          Document file
          <input
            type="file"
            accept=".pdf,image/jpeg,image/png,image/webp"
            disabled={busy}
            onChange={(event) => {
              setFile(event.target.files?.[0]);
              reset();
            }}
          />
        </label>
        <label className="rg-field">
          Document type
          <select
            value={kind}
            disabled={busy}
            onChange={(event) => {
              setKind(event.target.value as DocumentKind | '');
              reset();
            }}
          >
            <option value="">Choose the document type</option>
            {kinds.map((value) => (
              <option key={value} value={value}>
                {kindLabels[value]}
              </option>
            ))}
          </select>
        </label>
        <button
          className="rg-button secondary self-start"
          type="button"
          disabled={!file || !kind || busy}
          onClick={() =>
            void act(async () => {
              if (file && kind) setDraft(await describeFile(file, kind));
            })
          }
        >
          Inspect locally
        </button>
        {file && draft && (
          <>
            <p>
              {draft.mime} · {draft.bytes} bytes
              {draft.width
                ? ' · ' + draft.width + ' × ' + draft.height + ' pixels'
                : ''}
            </p>
            <Preview file={file} mime={draft.mime} />
            {['certificate', 'other', 'identity'].includes(draft.kind) && (
              <>
                <label className="rg-field">
                  OCR language
                  <select
                    value={language}
                    disabled={busy}
                    onChange={(event) =>
                      setLanguage(event.target.value as OcrLanguage)
                    }
                  >
                    <option value="eng">English</option>
                    <option value="hin">English and Hindi</option>
                    <option value="tam">English and Tamil</option>
                  </select>
                </label>
                <button
                  className="rg-button secondary self-start"
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void act(async () => {
                      setFields(undefined);
                      setConfirmed(false);
                      setFields(await readDocument(file, language));
                    })
                  }
                >
                  Read fields locally
                </button>
                {fields && (
                  <>
                    {fieldNames.map((field) => (
                      <label key={field} className="rg-field">
                        {fieldLabels[field]}
                        <input
                          maxLength={100}
                          autoComplete="off"
                          value={fields[field] ?? ''}
                          onChange={(event) => {
                            setFields({
                              ...fields,
                              [field]: event.target.value,
                            });
                            setConfirmed(false);
                          }}
                        />
                      </label>
                    ))}
                    <label className="rg-checkline">
                      <input
                        type="checkbox"
                        checked={confirmed}
                        onChange={(event) => setConfirmed(event.target.checked)}
                      />{' '}
                      I checked these fields against the original.
                    </label>
                  </>
                )}
              </>
            )}
            {draft.kind === 'identity' ? (
              <p>
                Sensitive identity documents are available for this session
                only.
              </p>
            ) : (
              <>
                <label className="rg-checkline">
                  <input
                    type="checkbox"
                    checked={allowSave}
                    onChange={(event) => setAllowSave(event.target.checked)}
                  />{' '}
                  I want to save this original on this device and confirm it is
                  free of sensitive identity documents such as Aadhaar or PAN.
                </label>
                <button
                  type="button"
                  className="rg-button self-start"
                  disabled={!allowSave || busy}
                  onClick={() =>
                    void act(async () => {
                      const verified =
                        fields && confirmed
                          ? confirmDocumentFields(fields, true).fields
                          : undefined;
                      await saveOriginal(
                        keys,
                        file,
                        { ...draft, fields: verified },
                        signal,
                      );
                      setRecords(await listOriginals(keys));
                      setAllowSave(false);
                      setMessage('Original saved in the encrypted vault.');
                    })
                  }
                >
                  Save encrypted original
                </button>
              </>
            )}
          </>
        )}
        {message && <p role="status">{message}</p>}
      </section>
      <section className="rg-panel rg-stack">
        <h2>Saved originals</h2>
        {!records.length && <p>No saved originals.</p>}
        {records.map(({ id, original }) => (
          <article key={id} className="rg-stack">
            <h3 className="break-all">{original.name}</h3>
            <p>
              {kindLabels[original.kind]} · {original.bytes} bytes
            </p>
            <div className="rg-actions">
              <button
                type="button"
                className="rg-button secondary"
                disabled={busy}
                onClick={() =>
                  void act(async () => setOpened(await openOriginal(keys, id)))
                }
              >
                Preview {original.name}
              </button>
              <button
                type="button"
                className="rg-button secondary"
                disabled={busy}
                onClick={() => setRemove(id)}
              >
                Delete {original.name}
              </button>
            </div>
            {remove === id && (
              <div className="rg-actions">
                <button
                  type="button"
                  className="rg-button"
                  disabled={busy}
                  onClick={() =>
                    void act(async () => {
                      signal.throwIfAborted();
                      await deleteOriginal(id);
                      setRemove(undefined);
                      setOpened(undefined);
                      setRecords(await listOriginals(keys));
                    })
                  }
                >
                  Confirm deletion
                </button>
                <button
                  type="button"
                  className="rg-button secondary"
                  onClick={() => setRemove(undefined)}
                >
                  Cancel
                </button>
              </div>
            )}
          </article>
        ))}
        {opened && (
          <div className="rg-stack">
            <button
              type="button"
              className="rg-button secondary self-start"
              onClick={() => setOpened(undefined)}
            >
              Close preview
            </button>
            <Preview
              key={opened.original.hash}
              file={opened.file}
              mime={opened.original.mime}
            />
          </div>
        )}
      </section>
    </div>
  );
}

export function Vault() {
  return (
    <section className="rg-stack">
      <h1>Document vault</h1>
      <VaultGate>
        {(keys, signal) => <VaultContents keys={keys} signal={signal} />}
      </VaultGate>
    </section>
  );
}
