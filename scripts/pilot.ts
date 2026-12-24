import { pilot } from '../packages/watcher/src/pilot';
import { WatcherStore } from '../packages/watcher/src/store';
import { extractPages, readLocalPdf } from '../packages/rule-compiler/src/pdf';
import { containsQuote, sha256 } from '../packages/rule-compiler/src/compile';
import { ruleSchema } from '../packages/rule-schema/src';

const store = new WatcherStore('.rejectionguard/phase-b-cbi.sqlite');
try {
  const notice = store.show(pilot.notice);
  if (
    !notice ||
    notice.url !== pilot.noticeUrl ||
    notice.exam_key !== pilot.key ||
    notice.pageCount !== 7
  )
    throw new Error('Import the pinned UPSC notice first.');
  const bytes = await readLocalPdf('.rejectionguard/phase-b-gazette.pdf');
  if ('upsc-' + sha256(bytes) !== pilot.gazette)
    throw new Error('Unexpected Gazette edition');
  const pages = await extractPages(bytes, { ocr: false });
  store.ingest(
    {
      authority: 'UPSC',
      sourceUrl: pilot.gazetteUrl,
      classification: 'other',
      examKey: pilot.key,
      publicationDate: '2026-12-16',
      title: 'DoPT examination rules, Gazette 278880',
    },
    bytes,
    pages,
    [],
    new Date().toISOString(),
  );
  function candidate(
    id: string,
    page: number,
    pattern: RegExp,
    fields: Record<string, unknown>,
  ) {
    const sourceDocumentId = page === 15 ? pilot.gazette : pilot.notice;
    const source = store
      .show(sourceDocumentId)
      ?.pages.find((p) => p.page === page);
    const quote = source?.text.replace(/\s+/gu, ' ').match(pattern)?.[0];
    if (!quote || !containsQuote(source, quote))
      throw new Error('Missing citation for ' + id);
    return ruleSchema.parse({
      id,
      postCode: 'DSP',
      verified: true,
      reviewStatus: 'pending',
      confidence: 1,
      evidence: { sourceDocumentId, page, quote },
      ...fields,
    });
  }
  const rules = [
    candidate('department', 3, /The Examination is restricted.*?of CBI\./, {
      type: 'unsupported',
      requirement: 'Confirm eligible CBI departmental status',
      reason: 'unsupported',
    }),
    candidate(
      'service',
      15,
      /The candidates should have completed.*?throughout\./,
      {
        type: 'experience',
        requirement:
          'Confirm qualifying rank, regular service including training, and clean record',
        minMonths: 48,
        completedBy: '2026-01-01',
      },
    ),
    candidate('age', 15, /A candidate must not have attained.*?1986\./, {
      type: 'age',
      cutoffDate: '2026-01-01',
      dobNotBefore: '1986-01-02',
      lowerBoundInclusive: true,
    }),
    ...['SC', 'ST'].map((category) =>
      candidate(
        'relax-' + category,
        15,
        /However, the upper age limit.*?category\./,
        {
          type: 'relaxation',
          category,
          years: 5,
          conditions: ['Verify applicable relaxation with CBI'],
        },
      ),
    ),
    candidate('degree', 15, /The Educational Qualification.*?University\./, {
      type: 'qualification',
      level: 'bachelor',
    }),
    candidate(
      'recognition',
      15,
      /The Educational Qualification.*?University\./,
      {
        type: 'unsupported',
        requirement: 'Verify university recognition',
        reason: 'unsupported',
      },
    ),
    candidate('physical', 15, /Candidates must meet.*?these Rules\./, {
      type: 'unsupported',
      requirement: 'Check physical standards against Appendix II',
      reason: 'unsupported',
    }),
    candidate('application', 4, /The Online Application can be filled.*?\)\./, {
      type: 'date',
      event: 'Application window',
      date: '2026-12-16',
      endDate: '2027-01-05',
      time: '18:00',
      timezone: 'Asia/Kolkata',
      tentative: false,
    }),
    candidate(
      'routing',
      4,
      /Candidates are also required to route.*?11\.02\.2027\./,
      {
        type: 'unsupported',
        requirement: 'Check certified routing and both hard-copy receipt dates',
        reason: 'unsupported',
      },
    ),
    candidate(
      'photo',
      4,
      /Applicants are required to upload their photograph.*?\(CAF\)\./,
      {
        type: 'document',
        document: 'Photograph',
        preparation: { kind: 'photo', liveCapture: true },
      },
    ),
    candidate('signature', 4, /Applicants are required to sign.*?legible\./, {
      type: 'image',
      kind: 'signature',
      background: 'white',
    }),
    candidate(
      'signature-layout',
      4,
      /Applicants are required to sign.*?legible\./,
      {
        type: 'unsupported',
        requirement:
          'Manually confirm three stacked signatures in black ink and legibility',
        reason: 'unsupported',
      },
    ),
    candidate(
      'id',
      3,
      /The candidate should also have details.*?State\/Central Government\./,
      {
        type: 'unsupported',
        requirement: 'Check government photo ID details in the URN portal',
        reason: 'unsupported',
      },
    ),
    candidate('finality', 7, /The candidates should also note.*?submitted\./, {
      type: 'unsupported',
      requirement: 'Check all details before final submission',
      reason: 'unsupported',
    }),
  ];
  const snapshot = {
    documentId: pilot.notice,
    baseVersion: 0,
    posts: [
      {
        code: 'DSP',
        title: 'Deputy Superintendent of Police (CBI departmental only)',
      },
    ],
    rules,
  };
  const job = store.compilation
    .list()
    .find((j) => j.document_id === pilot.notice && j.state === 'ready');
  if (!job)
    throw new Error(
      'No ready draft. Run the compiler on the pilot database first.',
    );
  const review = store.compilationReview(job.id);
  if (
    !review ||
    review.savedSnapshot ||
    review.approvals.length ||
    review.published
  )
    throw new Error(
      'Draft already edited, approved or published. Open the existing review instead.',
    );
  const result = store.saveCompilationPreview(job.id, snapshot, 0);
  console.log({
    job: job.id,
    revision: result.revision,
    blockers: result.blockers,
  });
} finally {
  store.close();
}
