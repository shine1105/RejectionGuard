# Datasets and extraction benchmark

## Register official sources

Add manually collected official notices to [the source manifest](../datasets/notifications/sources.json). The manifest contains ten official PDFs across SSC, IBPS, UPSC, TNPSC and NTA, split between five development and five held-out documents. Hashes were computed from downloaded PDF bytes. Each entry needs an `id`, `authority`, `title`, HTTPS `sourceUrl`, ISO `publicationDate`, ISO timestamp `discoveredAt`, `classification`, lowercase SHA-256 `pdfHash`, and `split` of `development` or `held-out`. The same PDF hash cannot appear in both splits. Keep related versions and amendments together to avoid leaking substantially similar text across splits. Set aside held-out notices before tuning extraction.

## Record manual ground truth

Create `datasets/ground-truth/<source-id>.json` with `schemaVersion: 1`, `sourceDocumentId`, `pdfHash`, `manualReview: { reviewedBy, reviewedOn }` and `rules`. The rule objects follow the [rule schema](./RULE_SCHEMA.md). The reviewer should compare each rule against the PDF, then mark a captured quotation as `verified: true` and the interpretation as `reviewStatus: "approved"`. These fields record the reviewer’s assertion. The project owner must independently verify the official ground truth before running the benchmark. The source manifest records provenance. It does not assert rule-level review.

## Score an extraction

Save predictions as `{ "schemaVersion": 1, "documents": [{ "sourceDocumentId": "...", "rules": [] }] }` with rules from the extraction run. One prediction file corresponds to one split. Run from the repository root:

```sh
bun run benchmark:extraction held-out datasets/notifications/sources.json datasets/ground-truth predictions.json
```

- **Precision** divides exact rule matches by predicted rules. **Recall** divides exact matches by expected rules. Matching includes the rule type, post scope, and all rule-specific fields. IDs, evidence, confidence, and review metadata do not affect these scores. String arrays are compared with order ignored. Extra duplicates count as false positives.
- **Field accuracy** divides equal rule-specific fields by the union of fields in each aligned pair. Exact matches are paired first. Remaining rules align by type, post scope, and identifying fields such as category or event, using a deterministic greedy match. Unpaired rule fields count as wrong. Pairing is approximate when a notice has multiple near-identical rules.
- Per-type scores use the same denominators and expose unsupported-rule recall. Citation verification shows the count and share of emitted rules marked verified in the prediction file.
- Ratios range from 0 to 1. A zero denominator yields `null`. Missing predictions for a manifest document count as no extracted rules. The command refuses empty splits, unreviewed ground truth, manifest mismatches, and predictions from outside the selected split.

## Synthetic applicant cases

[Twenty synthetic profiles](../datasets/synthetic-applicants/cases.json) have expected check outcomes for this illustrative scenario:

- Applicants must be 18 through 30, inclusive, as of 1 January 2026. Age uses completed years. Missing birth dates require review.
- A bachelor’s degree must be complete by 31 December 2026, inclusive. A declared diploma alone needs manual review. A master’s degree without a bachelor’s record, an unknown bachelor’s completion date, or missing qualification information requires review.
- Category is fixture input. The illustrative scenario defines no category relaxations.

These are test expectations exercised by the deterministic validation engine. They are independent of official notification data and extraction scores.

## Model-free smoke evaluation

Run `bun run benchmark:smoke` to extract a generated one-page PDF, replay typed candidates, verify quotations, and exercise the scorer. The fixture includes a deliberately wrong qualification and a citation to the wrong page. Scores from this run measure the synthetic fixture. Official precision, recall, and unsupported-rule detection require owner-reviewed rule files and independent model predictions. [Evaluation results](../evidence/EVALUATION.md)
