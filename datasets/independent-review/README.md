# Independent held-out review

Give a reviewer who did not review the pilot these blank files, the [source manifest](../notifications/sources.json) and the [rule schema](../../docs/RULE_SCHEMA.md). Withhold model predictions, draft interpretations and scores.

1. Work on copies. For each ID, download the official sourceUrl and compare the output of `shasum -a 256 notice.pdf` with pdfHash. Stop and flag any mismatch.
2. Inspect every page, including scanned tables, footnotes and annexes. Record every supported rule with its post scope, exceptions, units, inclusive boundaries, exact quotation, source ID and PDF page. Keep a separate list of ambiguous clauses and unsupported rules for adjudication.
3. Verify each quotation and interpretation against the PDF. Only then set verified to true and reviewStatus to approved. Enter the actual reviewer identifier and review date (YYYY-MM-DD) after completing the document.
4. Return the completed copies for independent owner verification. Keep incomplete files outside ground-truth. After verification save as datasets/ground-truth/<source-id>.json and run `bun run benchmark:status`. Inspect the held-out section separately. Freeze the labels before comparing any predictions.

Blank worksheets carry no review or scoring credit. See the [scoring guide](../../docs/DATASETS.md).
