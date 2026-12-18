# Deterministic validation

The browser-compatible `@rejectionguard/validation-engine` package validates confirmed applicant fields against the effective rules for one notification version. It performs no network, storage, OCR, or model calls.

```ts
import { validateApplication } from '@rejectionguard/validation-engine';

const report = validateApplication({
  rules: effectiveRules,
  applicant: {
    dateOfBirth: '2000-05-12',
    categories: ['obc'],
    qualifications: [{ level: 'bachelor', completedOn: '2022-05-31' }],
  },
  context: {
    postCode: 'ASSISTANT',
    now: '2026-06-01T12:00:00Z',
    requirementsComplete: false,
  },
});
```

Malformed input raises a Zod validation error. The result contains individual checks, status counts, and an overall status. Unknown or unconfirmed inputs, conflicts, unapproved rules, and unsupported checks yield REVIEW. A definitive failure takes precedence in the overall status. Set `requirementsComplete` only after confirming the selected rule set covers the application. Omitting it adds a coverage review. An empty rule set cannot pass.

## Rule semantics

- **Age.** Published birth-date boundaries take precedence on their respective sides. For a DOB boundary, inclusivity refers to chronological birth dates. For a numerical boundary it refers to completed ages. In a non-leap year the completed-age calculation treats a February 29 birthday as reached on March 1. Prefer an exact published DOB range whenever the notice supplies one.
- **Relaxation.** A relaxation applies to a confirmed matching category and only extends the upper age limit. A category value like `obc + pwd` explicitly requires both labels. Multiple individual waivers must explicitly allow stacking. A combined rule overlapping other matching waiver rules requires review. Record confirmations of text conditions as `{ ruleId, condition }` and supply certificate details for certificate-dependent waivers. The age check includes supporting relaxation quotations when it passes with an extension.
- **Qualification.** Confirm one credential that satisfies the required level or an explicit accepted alternative, plus any required subjects, marks, and completion date. Higher qualifications and unspecified equivalencies can require review. Result-awaited rules do not waive a separate completion requirement.
- **Certificate.** A confirmed empty certificate list and an omitted list are treated differently. Set `certificateInventoryConfirmed: false` for a partial list so missing entries yield REVIEW. Set `categoriesConfirmed: true` with no categories only when the applicant explicitly confirms that none of the listed categories apply. Compare recorded issue dates, expiry, and the stated financial year. Confirm the format against the source text. Provide `certificateAsOf` when the rules establish an assessment date. A check evaluates declared details and does not authenticate a document.
- **Deadlines.** Pass an explicit ISO instant in `now`. The engine uses the rule’s timezone and treats Indian `IST` as `Asia/Kolkata`. The default review window is 24 hours. An exact cutoff, date-only cutoff on or before the deadline day, ambiguous local time, or unspecified opening time on the first day of a window requires review. Supply the authoritative active version after an extension. Conflicting deadlines for the same event produce REVIEW until the version is resolved.
- **Images.** Pass local measurements in `applicant.images` by image kind. Missing measurements produce REVIEW. Approved size, dimensions, and format checks contribute to the report with their page evidence. Background estimates and photograph age may require review. [Browser processing guide](./BROWSER_PROCESSING.md)
- **Scope.** Age, relaxation, qualification, certificate, deadline, image, and [identity checks](./IDENTITY.md) are implemented. Other rule kinds produce REVIEW. Use `conflictingRuleIds` for unresolved problems found during rule compilation or review.

See the [synthetic applicant dataset](../datasets/synthetic-applicants/cases.json) for illustrative cases.
