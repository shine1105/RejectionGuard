import { useRef, useState, type FormEvent } from 'react';
import {
  educationLevel,
  educationLevels,
  type Applicant,
} from '@rejectionguard/validation-engine';
import type { Rule } from '@rejectionguard/rule-schema';
import { inspectImage } from '@rejectionguard/image-checker';
import { confirmedApplicant, formPlan, identityLabels } from './form-plan';

function levelLabel(value: string) {
  const level = educationLevel(value);
  return level ? educationLevels[level] : value;
}

const imagesLabels = {
  photo: 'Photograph',
  signature: 'Scanned signature',
  thumb: 'Thumb impression',
} as const;
type ImageKind = keyof typeof imagesLabels;

export function PublishedForm({
  sample,
  formRef,
  rules,
  post,
  hidden,
  onRun,
}: {
  sample: boolean;
  formRef: React.RefObject<HTMLFormElement | null>;
  rules: Rule[];
  post: string;
  hidden: boolean;
  onRun: (applicant: Applicant) => void;
}) {
  const [categories, setCategories] = useState<string[]>([]);
  const [confirmed, setConfirmed] = useState(sample);
  const [images, setImages] = useState<NonNullable<Applicant['images']>>({});
  const [pending, setPending] = useState<Partial<Record<ImageKind, boolean>>>(
    {},
  );
  const [errors, setErrors] = useState<Partial<Record<ImageKind, string>>>({});
  const requests = useRef<Partial<Record<ImageKind, symbol>>>({});
  const plan = formPlan(rules, post, categories);
  const hasRecords =
    plan.dateOfBirth ||
    plan.applicationFields.length ||
    plan.categories.length ||
    plan.experience.length ||
    plan.qualifications.length ||
    plan.certificates.length ||
    plan.documents.length ||
    plan.conditions.length;

  async function measure(kind: ImageKind, file?: File) {
    const token = Symbol(kind);
    requests.current[kind] = token;
    setImages((values) => ({ ...values, [kind]: undefined }));
    setErrors((values) => ({ ...values, [kind]: undefined }));
    setPending((values) => ({ ...values, [kind]: Boolean(file) }));
    if (!file) return;
    try {
      const picture = await inspectImage(file);
      if (requests.current[kind] === token)
        setImages((values) => ({ ...values, [kind]: picture }));
    } catch (error) {
      if (requests.current[kind] === token)
        setErrors((values) => ({
          ...values,
          [kind]:
            error instanceof Error
              ? error.message
              : 'Could not measure this image.',
        }));
    } finally {
      if (requests.current[kind] === token)
        setPending((values) => ({ ...values, [kind]: false }));
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (Object.values(pending).some(Boolean)) return;
    onRun(
      confirmedApplicant(
        new FormData(event.currentTarget),
        plan,
        categories,
        images,
      ),
    );
  }

  return (
    <form
      ref={formRef}
      className={hidden ? 'hidden' : 'rg-panel rg-stack'}
      onSubmit={submit}
      onChange={(event) => {
        if (
          !(event.target instanceof HTMLInputElement) ||
          event.target.name !== 'confirm'
        )
          setConfirmed(false);
      }}
      autoComplete="off"
    >
      {plan.dateOfBirth && (
        <label className="rg-field">
          Application date of birth
          <input
            type="date"
            name="dateOfBirth"
            defaultValue={sample ? '1995-01-02' : undefined}
          />
        </label>
      )}
      {plan.applicationFields.map((field) => (
        <label className="rg-field" key={field}>
          Application {identityLabels[field].toLowerCase()}
          <input
            name={'application:' + field}
            defaultValue={sample ? 'Mira Synthetic' : undefined}
            maxLength={256}
          />
        </label>
      ))}
      {plan.categories.length > 0 && (
        <fieldset className="rg-stack min-w-0">
          <legend>Categories you are applying under</legend>
          {plan.categories.map((category) => (
            <label className="rg-checkline" key={category}>
              <input
                type="checkbox"
                checked={categories.includes(category)}
                onChange={(event) => {
                  const checked = event.target.checked;
                  if (checked) {
                    const none =
                      event.currentTarget.form?.elements.namedItem(
                        'no-category',
                      );
                    if (none instanceof HTMLInputElement) none.checked = false;
                  }
                  setCategories((values) =>
                    checked
                      ? [...values, category]
                      : values.filter((value) => value !== category),
                  );
                }}
              />
              {category}
            </label>
          ))}
          <label className="rg-checkline">
            <input
              name="no-category"
              defaultChecked={sample}
              type="checkbox"
              onChange={(event) => {
                if (event.target.checked) setCategories([]);
              }}
            />{' '}
            No listed category applies
          </label>
        </fieldset>
      )}
      {plan.conditions.map(({ key, condition }) => (
        <label className="rg-checkline" key={key}>
          <input name={key} type="checkbox" /> {condition}
        </label>
      ))}
      {plan.experience.map((rule) => (
        <fieldset key={rule.id} className="rg-stack">
          <legend>
            Qualifying service
            {rule.completedBy ? ' as of ' + rule.completedBy : ''}
          </legend>
          <p>{rule.requirement}</p>
          <div className="rg-fields">
            <label className="rg-field">
              Years of service
              <input
                name={'years:' + rule.id}
                defaultValue={sample ? '5' : undefined}
                type="number"
                inputMode="numeric"
                min="0"
                max="120"
                step="1"
                placeholder="Completed years"
              />
            </label>
            <label className="rg-field">
              Additional months
              <select name={'months:' + rule.id}>
                {Array.from({ length: 12 }, (_, i) => (
                  <option key={i} value={i}>
                    {i}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <p className="rg-meta">
            Enter 0 years for less than a year. Leave years blank if unsure.
          </p>
        </fieldset>
      ))}
      {plan.qualifications.map((rule) => (
        <fieldset className="rg-stack min-w-0" key={rule.id}>
          <legend>Qualification requirement · {levelLabel(rule.level)}</legend>
          <label className="rg-field">
            Qualification held
            <select
              name={'qualification:' + rule.id}
              defaultValue={sample ? 'bachelor' : undefined}
            >
              <option value="">Choose a level or leave for review</option>
              {Object.entries(educationLevels).map(([value, label]) => (
                <option value={value} key={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label className="rg-field">
            Degree name (optional)
            <input
              name={'degree:' + rule.id}
              defaultValue={sample ? 'B.Sc' : undefined}
              maxLength={256}
              placeholder="B.Sc, B.A or B.Tech"
            />
          </label>
          {!!rule.acceptedQualifications?.length && (
            <p>
              Listed alternatives · {rule.acceptedQualifications.join(', ')}
            </p>
          )}
          {rule.completedBy && (
            <label className="rg-field">
              Qualification completion date
              <input
                type="date"
                name={'completion:' + rule.id}
                defaultValue={sample ? '2017-05-30' : undefined}
              />
            </label>
          )}
          {!!rule.subjects?.length && (
            <label className="rg-field">
              Subjects completed, separated by commas
              <input name={'subjects:' + rule.id} />
            </label>
          )}
          {rule.minPercent !== undefined && (
            <label className="rg-field">
              Qualification percentage
              <input
                type="number"
                min="0"
                max="100"
                step="any"
                name={'percent:' + rule.id}
                defaultValue={sample ? '75' : undefined}
              />
            </label>
          )}
          <label className="rg-field">
            Result status
            <select
              name={'result:' + rule.id}
              defaultValue={sample ? 'issued' : undefined}
            >
              <option value="">Choose result status</option>
              <option value="issued">Issued</option>
              <option value="awaiting">Awaiting result</option>
            </select>
          </label>
        </fieldset>
      ))}
      {plan.documents.map(({ source, fields }) => (
        <fieldset className="rg-stack min-w-0" key={source}>
          <legend>Identity source · {source}</legend>
          {fields.map((field) => (
            <label className="rg-field" key={field}>
              {source} {identityLabels[field].toLowerCase()}
              <input
                type={field === 'dateOfBirth' ? 'date' : 'text'}
                name={'document:' + JSON.stringify([source, field])}
                maxLength={256}
                onChange={(event) => {
                  const confirmation =
                    event.currentTarget.form?.elements.namedItem(
                      'document:' + source,
                    );
                  if (confirmation instanceof HTMLInputElement)
                    confirmation.checked = false;
                }}
              />
            </label>
          ))}
          <label className="rg-checkline">
            <input type="checkbox" name={'document:' + source} /> I checked
            these fields against {source}.
          </label>
        </fieldset>
      ))}
      {plan.certificates.map(({ name, issue, expiry, year, formats }) => (
        <fieldset className="rg-stack min-w-0" key={name}>
          <legend>{name}</legend>
          <label className="rg-checkline">
            <input type="checkbox" name={'held:' + name} /> I have this
            certificate.
          </label>
          {issue && (
            <label className="rg-field">
              Issue date <input type="date" name={'issue:' + name} />
            </label>
          )}
          {expiry && (
            <label className="rg-field">
              Valid through <input type="date" name={'expiry:' + name} />
            </label>
          )}
          {year && (
            <label className="rg-field">
              Financial year (YYYY-YY){' '}
              <input pattern="[0-9]{4}-[0-9]{2}" name={'year:' + name} />
            </label>
          )}
          {formats.map((format, index) => (
            <label className="rg-checkline" key={format}>
              <input
                type="checkbox"
                name={'format:' + JSON.stringify([name, index])}
              />
              Certificate matches this instruction · {format}
            </label>
          ))}
        </fieldset>
      ))}
      {!!plan.certificates.length && (
        <label
          className="rg-checkline"
          key={JSON.stringify(plan.certificates.map(({ name }) => name))}
        >
          <input type="checkbox" name="certificate-inventory" /> I marked every
          listed certificate I have.
        </label>
      )}
      {plan.images.map((kind) => (
        <div className="rg-stack min-w-0" key={kind}>
          <label className="rg-field">
            {imagesLabels[kind]}
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(event) => void measure(kind, event.target.files?.[0])}
            />
          </label>
          {pending[kind] && <p role="status">Measuring image…</p>}
          {errors[kind] && <p role="alert">{errors[kind]}</p>}
          {images[kind] && (
            <p role="status">{imagesLabels[kind]} measured locally.</p>
          )}
        </div>
      ))}
      {Boolean(hasRecords) && (
        <label className="rg-checkline">
          <input
            type="checkbox"
            name="confirm"
            checked={confirmed}
            onChange={(event) => setConfirmed(event.target.checked)}
          />
          I checked the details I entered against my records.
        </label>
      )}
      <button
        className="rg-button self-start"
        type="submit"
        disabled={Object.values(pending).some(Boolean)}
      >
        Run preflight
      </button>
    </form>
  );
}
