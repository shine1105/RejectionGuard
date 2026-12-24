import { profileApplicant, type Profile } from '@rejectionguard/alerts';
import { validateApplication } from '@rejectionguard/validation-engine';
import type { Examination } from './preflight/catalog';
export function compareProfile(
  exams: Examination[],
  profile: Profile & { serviceYears?: number },
) {
  const applicant = profileApplicant(profile);
  return exams.flatMap((exam) =>
    (exam.posts.length ? exam.posts : [{ code: '', title: '' }]).map((post) => {
      const rules = exam.rules.filter((r) =>
        [
          'age',
          'qualification',
          'relaxation',
          'experience',
          'certificate',
          'unsupported',
        ].includes(r.type),
      );
      const report = validateApplication({
        rules,
        context: {
          postCode: post.code || undefined,
          requirementsComplete: rules.some(
            (r) =>
              r.type !== 'relaxation' &&
              (!r.postCode || r.postCode === post.code),
          ),
        },
        applicant: {
          ...applicant,
          categoriesConfirmed: !!profile.category,
          service:
            profile.serviceYears === undefined
              ? []
              : rules
                  .filter((r) => r.type === 'experience')
                  .map((r) => ({
                    ruleId: r.id,
                    months: (profile.serviceYears ?? 0) * 12,
                  })),
        },
      });
      const group =
        report.status === 'PASS'
          ? 'Eligible'
          : report.status === 'FAIL'
            ? 'Not eligible'
            : 'Review';
      return {
        exam,
        post,
        group,
        reasons: [
          ...new Set(
            report.results
              .filter((r) => r.status === report.status)
              .map((r) => r.message),
          ),
        ],
      };
    }),
  );
}
