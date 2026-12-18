# Local identity matching

`@rejectionguard/name-match` compares two strings in the browser and returns a classification, an explanation, a manual confirmation flag, and a similarity score where applicable. The score is a heuristic, not a probability that two people are the same.

```ts
import { compareNames } from '@rejectionguard/name-match';

compareNames('P Madhubala', 'Madhubala P');
// ORDER_DIFFERS; manualConfirmationRequired: true
```

The matcher supports exact normalized tokens, token order, expanded or missing initials, joined or split tokens, small spelling changes, and limited Hindi or Tamil transliteration to Latin. It uses Unicode canonical normalization and preserves script letters and marks. Recognized leading honorifics can be removed. Ambiguous words that can be part of a name, such as Sri or Kumari, are retained. The spelling heuristic uses code-point Levenshtein distance, adjacent transpositions, and symmetric Jaro–Winkler similarity. It compares repeated tokens as a multiset when checking order.

Initial expansion requires a shared full name token. Every approximate or cross-script comparison requires manual confirmation. The transliteration tables cover common characters and patterns. They do not cover every script, spelling or pronunciation.

Digits, unexpected symbols, and detached combining marks produce `INSUFFICIENT_INPUT` so the applicant can check the captured text.

## Validation engine integration

A reviewed identity rule must name the source with `matchAgainst` and specify `requiredFields`. Use the document label supplied as `identity.documents[].source`, or use `all` when the rule expressly applies to every supplied document. Use a separate source-specific rule where a required document might be missing. Supported field keys are `name`, `dateOfBirth`, `fatherName`, `motherName`, and `parentName`. The engine never substitutes a parent field for another.

Supply values from the application and documents as `identity.application` and `identity.documents`. Each record has `confirmed: boolean` and a `fields` object. Only set `confirmed: true` after the applicant checks those values. Use ISO dates. For example:

```ts
const applicant = {
  identity: {
    application: {
      confirmed: true,
      fields: { name: 'Asha Rao', dateOfBirth: '2000-05-04' },
    },
    documents: [
      {
        source: 'class10',
        confirmed: true,
        fields: { name: 'Rao Asha', dateOfBirth: '2000-05-04' },
      },
    ],
  },
};
```

A verified DOB consistency rule can fail when confirmed dates differ. A name with a possible variation stays in REVIEW. An unexplained name difference can fail only when an approved, evidence-backed rule explicitly sets `comparison: 'exact'`. The default is `consistency`. Reports include the notification evidence and field status without echoing the personal names or dates.
