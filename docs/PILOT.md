# Phase B · UPSC CBI DSP departmental pilot

**Local publication verified on 23 December 2026.** The local pilot database contains an approval and a publication. A clean checkout starts with a pending draft. Cloudflare publication is a separate operation. This pilot covers one departmental post. General applicants cannot use it to determine eligibility. The checkout keeps all pilot state separate from the default catalog and the independent benchmark.

## Review the existing draft

From the primary checkout use `bun run pilot:review`. Open the loopback URL printed in your terminal. Sign in as `reviewer` with the session password shown locally. Never share the password. Select the CBI DSP 2027 draft. The saved revision is a proposed interpretation assembled from both documents. Compare it with the original compiler candidates, conflicts and rejections in the same page.

Open Job 1. Check the interpreted fields and the quotation against each linked page. Select approved, pending or rejected for each rule. Use **Save decisions and preview** to save progress. Follow the link back to reload the latest revision before editing JSON. Corrections and decisions use separate forms. Saving one does not include unsaved edits in the other. Recheck the entire snapshot before confirming approval. Leave publication for a separate decision.

| Source                                                                                                | Review items                                                                                                                                                                                                                                            |
| ----------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [UPSC exam page](https://www.upsc.gov.in/active-examinations/cbi-dsp-ldce-3/)                         | Recheck dates, downloads, cancellations and corrigenda immediately before approval. No extra downloads were listed on 22 December 2026.                                                                                                                 |
| [Notice p. 3](https://www.upsc.gov.in/uploads/2026/11/Notif-CBI-DSP-LDCE-2027-Engl-161226.pdf#page=3) | Confirm departmental scope, registration requirements, supporting documents, ID and applicability of the referenced Gazette.                                                                                                                            |
| [Gazette p. 15](https://egazette.gov.in/WriteReadData/2026/278880.pdf#page=15)                        | Confirm the 2026 cutoff despite the 2027 exam year, birth-date boundary, category relief, university recognition, service and record conditions. Review physical standards in Appendix II and remaining rules separately.                               |
| [Notice p. 4](https://www.upsc.gov.in/uploads/2026/11/Notif-CBI-DSP-LDCE-2027-Engl-161226.pdf#page=4) | Confirm opening and closing dates, proposed India time interpretation, live capture, three signatures, paper and ink, and separate hard-copy receipt deadlines. Verify current [portal instructions](https://upsconline.nic.in/) for file restrictions. |
| [Notice p. 7](https://www.upsc.gov.in/uploads/2026/11/Notif-CBI-DSP-LDCE-2027-Engl-161226.pdf#page=7) | Check finality of submission, consistent signatures, admission documents and other instructions.                                                                                                                                                        |

The post code DSP is an internal identifier. The draft has incomplete coverage. Check every page for missing conditions, especially registration, communication and admission rules. Mark only verified interpretations approved. Keep uncertain requirements under manual review. Preview, approval and publication are distinct actions. Stop before publication until the review is complete.

## Recreate in a clean checkout

The commands below fetch only the public documents. They require a local Ollama server with qwen3:4b-instruct. Never run them against the main catalog.

```sh
mkdir -p .rejectionguard
export WATCHER_DB_PATH=.rejectionguard/phase-b-cbi.sqlite
bun run watch:admin import datasets/pilots/cbi-dsp-2027.json
curl -fsS --max-time 60 --max-filesize 26214400 https://egazette.gov.in/WriteReadData/2026/278880.pdf -o .rejectionguard/phase-b-gazette.pdf
LLM_PROVIDER=ollama LLM_MODEL=qwen3:4b-instruct bun run watch:compile once
bun scripts/pilot.ts
bun scripts/pilot-check.ts
unset WATCHER_DB_PATH
```

The pilot script verifies both document hashes and page excerpts before saving a pending revision. It refuses to overwrite existing edits. Run `bun scripts/pilot-check.ts` to test the local publication against synthetic applicants with its original evidence. For a fresh pending draft, the checker instead rehearses the thresholds using synthetic evidence in memory. A clean baseline still needs human review for nonautomated requirements. A background estimate alone cannot reject a signature. The browser regression uses a fictional JPEG requirement to exercise a format failure. No JPEG-only restriction is asserted for this pilot.
