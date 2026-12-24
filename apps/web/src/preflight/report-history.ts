import type { Examination } from './catalog';
import type { Report } from './Preflight';

// Only public rule references and outcomes. Messages can contain applicant data.
export function historySummary(
  exam: Examination,
  post: string,
  report: Report,
) {
  return {
    exam: exam.id,
    version: exam.version,
    post,
    results: report.results.map(({ status, ruleId, reasonCode }) => ({
      ruleId,
      status,
      duration:
        reasonCode === 'SERVICE_MET' ||
        reasonCode === 'SERVICE_SHORT' ||
        reasonCode === 'SERVICE_MISSING',
    })),
  };
}

export function restoreSummary(
  exam: Examination,
  post: string,
  value: unknown,
): Report | undefined {
  if (
    !value ||
    typeof value !== 'object' ||
    !('exam' in value) ||
    value.exam !== exam.id ||
    !('version' in value) ||
    value.version !== exam.version ||
    !('post' in value) ||
    value.post !== post ||
    !('results' in value) ||
    !Array.isArray(value.results) ||
    !value.results.length
  )
    return;
  const results: Report['results'] = [];
  const summary = { pass: 0, review: 0, fail: 0 };
  for (const entry of value.results) {
    if (!entry || typeof entry !== 'object') return;
    const { ruleId, status, duration } = entry;
    if (status !== 'PASS' && status !== 'FAIL' && status !== 'REVIEW') return;
    const rule = exam.rules.find(
      (r) => r.id === ruleId && (!r.postCode || r.postCode === post),
    );
    if (!rule && (ruleId !== undefined || status !== 'REVIEW')) return;
    summary[
      status === 'PASS' ? 'pass' : status === 'FAIL' ? 'fail' : 'review'
    ]++;
    results.push({
      ruleId: rule?.id,
      check: rule?.type ?? 'coverage',
      status,
      evidence: rule?.evidence,
      reasonCode:
        duration && rule?.type === 'experience'
          ? 'SERVICE_DURATION'
          : 'SUMMARY',
      message:
        status === 'REVIEW'
          ? 'Confirm this item against the official notice.'
          : status === 'FAIL'
            ? 'The previous check found a problem. Run preflight for details.'
            : 'The previous check passed.',
    });
  }
  return {
    results,
    summary,
    status: summary.fail ? 'FAIL' : summary.review ? 'REVIEW' : 'PASS',
  };
}
