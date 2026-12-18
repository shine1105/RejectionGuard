# Rule schema

Import Zod validators, inferred types, and JSON Schema objects from `@rejectionguard/rule-schema`.

```ts
import { ruleSchema, type Rule } from '@rejectionguard/rule-schema';

const input: unknown = JSON.parse(jsonText);
const rule: Rule = ruleSchema.parse(input);
```

The [synthetic age fixture](../packages/rule-schema/fixtures/valid-age.json) shows an age rule with page-level evidence.

## Evidence and review

Every rule carries an original quotation, a 1-based page, and a source document ID. `verified` records whether the quotation was found in the source. `reviewStatus` tracks semantic review independently. Neither confidence nor schema validation establishes eligibility. Downstream evaluation must prevent PASS when evidence is unverified or the rule is unapproved, unsupported, or conflicting. Retain unsupported and ambiguous requirements using the `unsupported` rule so the engine can return REVIEW.

## Formats and units

- Calendar dates use ISO `YYYY-MM-DD`. Times use ISO local time, with the timezone recorded separately when available.
- Ages and age relaxations use whole years. Experience uses whole months. Percentages range from 0 to 100 and confidence ranges from 0 to 1.
- Image dimensions use pixels, limits in KB use decimal kilobytes (1 KB = 1,000 bytes), and photograph age uses whole months.
- Fees use integer minor currency units. For example, `{ "currency": "INR", "amountMinorUnits": 10000 }` represents ₹100.
- Financial years use `YYYY-YY`, for example `2026-27`. Notifications use lowercase hexadecimal SHA-256 hashes. Source authority and URL allowlisting are checked by ingestion.

## JSON Schema

`ruleJsonSchema`, `evidenceJsonSchema`, `notificationJsonSchema`, and `checkResultJsonSchema` export Draft 2020-12 JSON Schema objects for consumers and structured output adapters. Run Zod validation on incoming data after JSON Schema validation. Cross-field checks such as chronological order and minimum/maximum ordering are Zod refinements.

## Identity rules

An identity rule can set `matchAgainst`, `requiredFields`, and `comparison`. Set `comparison: "exact"` only when a verified notification expressly requires exact name matching. See [the identity guide](./IDENTITY.md) for field names, record shapes, and review behavior.
