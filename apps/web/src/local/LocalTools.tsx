import { useEffect, useState, type FormEvent } from 'react';
import {
  confirmDocumentFields,
  fieldLabels,
  type DocumentFields,
} from '@rejectionguard/doc-reader';
import {
  correctImage,
  inspectImage,
  type ImageFormat,
  type Picture,
} from '@rejectionguard/image-checker';
import { detectFaces, readDocument, type OcrLanguage } from './runtime';

const button =
  'rounded-lg bg-indigo-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50';
const input = 'rounded border border-slate-300 bg-white px-2 py-1';
const fields = Object.keys(fieldLabels) as (keyof DocumentFields)[];

export function DocumentReader({
  onConfirm,
}: {
  onConfirm?: (fields: DocumentFields) => void;
}) {
  const [file, setFile] = useState<File>();
  const [language, setLanguage] = useState<OcrLanguage>('eng');
  const [draft, setDraft] = useState<DocumentFields>();
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  async function read() {
    if (!file) return;
    setBusy(true);
    setDraft(undefined);
    setConfirmed(false);
    setMessage('');
    try {
      const values = await readDocument(file, language);
      setDraft(values);
      setMessage(
        Object.keys(values).length
          ? 'Check the suggested fields against your document.'
          : 'Enter the fields you can verify on the original document.',
      );
    } catch {
      setDraft({});
      setMessage(
        'The document could not be read. Use a supported PDF or image up to 20 MiB, or enter the fields from your original.',
      );
    } finally {
      setBusy(false);
    }
  }

  function confirm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft) return;
    try {
      const { fields } = confirmDocumentFields(draft, true);
      setDraft(fields);
      onConfirm?.(fields);
      setConfirmed(true);
      setMessage('Fields confirmed for this session.');
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : 'Check the document fields.',
      );
    }
  }

  return (
    <section className="grid content-start gap-3">
      <h3 className="text-lg font-semibold">Read a document</h3>
      <label className="grid gap-1">
        PDF or document image
        <input
          type="file"
          accept=".pdf,image/jpeg,image/png,image/webp"
          disabled={busy}
          onChange={(event) => {
            setFile(event.currentTarget.files?.[0]);
            setDraft(undefined);
            setConfirmed(false);
            setMessage('');
          }}
        />
      </label>
      <label className="grid gap-1">
        Document language
        <select
          className={input}
          value={language}
          disabled={busy}
          onChange={(event) => setLanguage(event.target.value as OcrLanguage)}
        >
          <option value="eng">English</option>
          <option value="hin">Hindi and English</option>
          <option value="tam">Tamil and English</option>
        </select>
      </label>
      <button
        type="button"
        className={button}
        disabled={!file || busy}
        onClick={() => void read()}
      >
        {busy ? 'Reading document…' : 'Read fields'}
      </button>
      {draft && (
        <form className="grid gap-3" onSubmit={confirm}>
          {fields.map((field) => (
            <label className="grid gap-1" key={field}>
              {fieldLabels[field]}
              <input
                autoComplete="off"
                className={input}
                maxLength={100}
                value={draft[field] ?? ''}
                onChange={(event) => {
                  setDraft({ ...draft, [field]: event.target.value });
                  setConfirmed(false);
                  setMessage('');
                }}
              />
            </label>
          ))}
          <button className={button} type="submit" disabled={confirmed}>
            Confirm against original
          </button>
        </form>
      )}
      <p role="status">{message}</p>
    </section>
  );
}

function ImageTools() {
  const [file, setFile] = useState<File>();
  const [kind, setKind] = useState('photo');
  const [picture, setPicture] = useState<Picture>();
  const [width, setWidth] = useState('');
  const [height, setHeight] = useState('');
  const [maxKB, setMaxKB] = useState('');
  const [format, setFormat] = useState<ImageFormat>('jpg');
  const [output, setOutput] = useState<{
    url: string;
    format: ImageFormat;
    bytes: number;
  }>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const url = output?.url;
  useEffect(
    () => () => {
      if (url) URL.revokeObjectURL(url);
    },
    [url],
  );

  async function inspect() {
    if (!file) return;
    setBusy(true);
    setPicture(undefined);
    setOutput(undefined);
    setMessage('');
    try {
      const value = await inspectImage(
        file,
        kind === 'photo' ? detectFaces : undefined,
      );
      setPicture(value);
      setWidth(String(value.width));
      setHeight(String(value.height));
      setFormat(value.format);
      setMaxKB(String(Math.ceil(value.bytes / 1024)));
    } catch {
      setMessage(
        'Choose a readable JPEG, PNG or WebP image up to 20 MiB and 32 megapixels.',
      );
    } finally {
      setBusy(false);
    }
  }

  async function correct(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!file) return;
    setBusy(true);
    setOutput(undefined);
    setMessage('');
    try {
      const blob = await correctImage(file, {
        width: Number(width),
        height: Number(height),
        maxBytes: Math.floor(Number(maxKB) * 1024),
        format,
      });
      setOutput({ url: URL.createObjectURL(blob), format, bytes: blob.size });
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : 'The image could not be corrected.',
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="grid content-start gap-3">
      <h3 className="text-lg font-semibold">Check a photo or signature</h3>
      <label className="grid gap-1">
        Image type
        <select
          className={input}
          value={kind}
          disabled={busy}
          onChange={(event) => {
            setKind(event.target.value);
            setPicture(undefined);
            setOutput(undefined);
            setMessage('');
          }}
        >
          <option value="photo">Photograph</option>
          <option value="signature">Signature</option>
          <option value="thumb">Thumb impression</option>
        </select>
      </label>
      <label className="grid gap-1">
        Image file
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          disabled={busy}
          onChange={(event) => {
            setFile(event.currentTarget.files?.[0]);
            setPicture(undefined);
            setOutput(undefined);
            setMessage('');
          }}
        />
      </label>
      <button
        type="button"
        className={button}
        disabled={!file || busy}
        onClick={() => void inspect()}
      >
        {busy && !picture ? 'Checking image…' : 'Check image'}
      </button>
      {picture && (
        <>
          <ul className="grid gap-1 rounded-lg bg-slate-50 p-3">
            <li>
              {picture.format.toUpperCase()} · {picture.width} ×{' '}
              {picture.height} pixels · {(picture.bytes / 1024).toFixed(2)} KB
            </li>
            <li>Aspect ratio {(picture.width / picture.height).toFixed(2)}</li>
            <li>Background estimate {picture.background}</li>
            {kind === 'photo' && (
              <li>
                {picture.faces === undefined
                  ? 'Face detection unavailable. Check the photograph manually.'
                  : `${picture.faces.length} ${picture.faces.length === 1 ? 'face' : 'faces'} detected. Check positioning against the notice.`}
              </li>
            )}
            {picture.faces?.length === 1 && (
              <li>
                Face center{' '}
                {Math.round(
                  ((picture.faces[0].x + picture.faces[0].width / 2) /
                    picture.width) *
                    100,
                )}
                % from left,{' '}
                {Math.round(
                  ((picture.faces[0].y + picture.faces[0].height / 2) /
                    picture.height) *
                    100,
                )}
                % from top
              </li>
            )}
          </ul>
          <form
            className="grid gap-3"
            onSubmit={(event) => void correct(event)}
          >
            <fieldset
              className="grid gap-2"
              disabled={busy}
              onChange={() => {
                setOutput(undefined);
                setMessage('');
              }}
            >
              <legend className="mb-2 font-semibold">
                Create a corrected copy
              </legend>
              <label className="grid gap-1">
                Width in pixels
                <input
                  className={input}
                  type="number"
                  required
                  min="1"
                  max="8192"
                  value={width}
                  onChange={(event) => setWidth(event.target.value)}
                />
              </label>
              <label className="grid gap-1">
                Height in pixels
                <input
                  className={input}
                  type="number"
                  required
                  min="1"
                  max="8192"
                  value={height}
                  onChange={(event) => setHeight(event.target.value)}
                />
              </label>
              <label className="grid gap-1">
                Maximum size in KB
                <input
                  className={input}
                  type="number"
                  required
                  min="0.1"
                  step="any"
                  value={maxKB}
                  onChange={(event) => setMaxKB(event.target.value)}
                />
              </label>
              <label className="grid gap-1">
                Format
                <select
                  className={input}
                  value={format}
                  onChange={(event) =>
                    setFormat(event.target.value as ImageFormat)
                  }
                >
                  <option value="jpg">JPEG</option>
                  <option value="png">PNG</option>
                  <option value="webp">WebP</option>
                </select>
              </label>
              <button className={button} type="submit">
                {busy ? 'Creating copy…' : 'Create copy'}
              </button>
            </fieldset>
          </form>
        </>
      )}
      {output && (
        <a
          className={button}
          href={output.url}
          download={'rejectionguard-corrected.' + output.format}
        >
          Download corrected copy ({(output.bytes / 1024).toFixed(2)} KB)
        </a>
      )}
      <p role="status">{message}</p>
    </section>
  );
}

export function LocalTools() {
  return (
    <details className="mt-6 rounded-2xl border border-slate-200 bg-white p-5">
      <summary className="cursor-pointer font-semibold">
        Document and image tools
      </summary>
      <p className="my-4 text-sm text-slate-600">
        Files are processed in this browser. Check extracted values and image
        requirements against your original documents and the official notice.
      </p>
      <div className="grid gap-8 md:grid-cols-2">
        <DocumentReader />
        <ImageTools />
      </div>
    </details>
  );
}
