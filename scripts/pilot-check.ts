// Read-only rehearsal. Never persist simulated statuses or applicant data.
import { Database } from 'bun:sqlite';
import { strict as assert } from 'node:assert';
import { z } from 'zod';
import { notificationSchema, ruleSchema } from '../packages/rule-schema/src';
import { validateApplication } from '../packages/validation-engine/src';
import { pilot } from '../packages/watcher/src/pilot';

const db = new Database('.rejectionguard/phase-b-cbi.sqlite', {
  readonly: true,
});
const entry = db
  .query<
    { rules: string },
    [string]
  >("SELECT json_extract(draft,'$.review.snapshot.rules') AS rules FROM compilation_jobs WHERE document_id=? AND json_extract(draft,'$.review.snapshot.rules') IS NOT NULL ORDER BY id DESC LIMIT 1")
  .get(pilot.notice);
const published = db
  .query<
    { data: string },
    [string]
  >('SELECT n.data FROM notifications n JOIN compilation_publications p ON p.notification_id=n.id WHERE n.source_id=? ORDER BY n.version DESC LIMIT 1')
  .get(pilot.notice);
db.close();
if (!entry) throw new Error('Prepare the local review draft first.');
const proposed = z.array(ruleSchema).parse(JSON.parse(entry.rules));
if (!published)
  assert(
    proposed.every((rule) => rule.reviewStatus === 'pending' && rule.verified),
    'Only run on the initial pending draft.',
  );
const context = { postCode: 'DSP', now: '2026-12-22T01:00:00Z' };
const signature = {
  background: 'white',
  format: 'jpg',
  width: 300,
  height: 180,
  bytes: 24000,
};
const applicant = {
  dateOfBirth: '1986-01-02',
  categoriesConfirmed: true,
  qualifications: [{ level: 'bachelor' }],
  images: { signature },
};
const rules = published
  ? notificationSchema.parse(JSON.parse(published.data)).rules
  : proposed.map((rule) => ({
      ...rule,
      reviewStatus: 'approved' as const,
      evidence: {
        sourceDocumentId: 'synthetic',
        page: 1,
        quote: 'Synthetic rehearsal.',
      },
    }));
if (published) {
  assert.deepEqual(
    rules,
    proposed,
    'Draft and publication differ. Check the revision before testing.',
  );
  assert(rules.every((r) => r.verified && r.reviewStatus === 'approved'));
} else {
  const locked = validateApplication({ rules: proposed, applicant, context });
  assert.equal(locked.summary.pass + locked.summary.fail, 0);
  assert.equal(locked.status, 'REVIEW');
}
const run = (overrides: Record<string, unknown> = {}, now = context.now) =>
  validateApplication({
    rules,
    applicant: { ...applicant, ...overrides },
    context: { ...context, now },
  });
assert(
  run({ qualifications: [{ level: 'diploma' }] }).results.some(
    (r) => r.ruleId === 'degree' && r.status === 'REVIEW',
  ),
);
const baseline = run();
assert.equal(baseline.status, 'REVIEW');
for (const id of ['age', 'degree', 'application', 'signature'])
  assert(
    baseline.results.some((r) => r.ruleId === id && r.status === 'PASS'),
    id,
  );
for (const [id, result] of [
  ['age', run({ dateOfBirth: '1986-01-01' })],

  ['application', run({}, '2027-01-05T12:30:01Z')],
] as const) {
  assert.deepEqual(
    result.results.filter((r) => r.status === 'FAIL').map((r) => r.ruleId),
    [id],
  );
}
assert(
  run({
    images: { signature: { ...signature, background: 'black' } },
  }).results.some((r) => r.ruleId === 'signature' && r.status === 'REVIEW'),
);
assert(
  run({ dateOfBirth: '1985-01-02', categories: ['SC'] }).results.some(
    (r) => r.ruleId === 'age' && r.status === 'REVIEW',
  ),
);
assert(
  run({}, '2027-01-05T12:30:00Z').results.some(
    (r) => r.reasonCode === 'DEADLINE_APPROACHING',
  ),
);
console.log(
  published
    ? 'Checked local publication with original evidence.'
    : 'Pending rules stayed inactive.',
  'Four measurable checks passed in the baseline. Two isolated failures, qualification mismatch review, signature review, relaxation review and deadline boundary passed.',
);
