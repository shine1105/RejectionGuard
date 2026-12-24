import type { Evidence, Rule } from '@rejectionguard/rule-schema';

export type Examination = {
  slug?: string;
  id: string;
  code: string;
  title: string;
  authority: string;
  summary: string;
  published: string;
  deadline?: string;
  version?: number;
  evidenceSources?: ReadonlyMap<string, { title: string; sourceUrl: string }>;
  sourceUrl: string;
  posts: { code: string; title: string }[];
  rules: Rule[];
  requirementsComplete: boolean;
};

const sourceDocumentId = 'ssc-cgl-2024-original';
const posts = [
  { code: 'auditor-cag', title: 'Auditor · C&AG' },
  { code: 'accountant-cag', title: 'Accountant · C&AG' },
];

function metadata(id: string, page: number, section: string, quote: string) {
  return {
    id,
    evidence: { sourceDocumentId, page, section, quote },
    verified: true,
    confidence: 1,
    reviewStatus: 'approved' as const,
  };
}

export const examinations: Examination[] = [
  {
    id: sourceDocumentId,
    slug: 'ssc-cgl-2024',
    code: 'SSC CGL 2024',
    title: 'Combined Graduate Level Examination, 2024',
    authority: 'Staff Selection Commission',
    summary:
      'Archived recruitment notice for Group B and Group C posts. This preflight covers two C&AG posts from the original notice.',
    published: '2024-06-24',
    deadline: '2024-07-24T23:00:00+05:30',
    sourceUrl:
      'https://ssc.gov.in/api/attachment/uploads/masterData/NoticeBoards/Notice_of_CGLE_2024_06_24.pdf',
    posts,
    requirementsComplete: false,
    rules: [
      ...posts.map(
        ({ code }): Rule => ({
          ...metadata(
            `age-${code}`,
            5,
            '5.1(i) · posts assigned the 18–27 range on page 3',
            '02-08-1997',
          ),
          type: 'age',
          postCode: code,
          cutoffDate: '2024-08-01',
          dobNotBefore: '1997-08-02',
          dobNotAfter: '2006-08-01',
        }),
      ),
      ...[
        ['sc', 5, '5 years'],
        ['st', 5, '5 years'],
        ['obc', 3, '3 years'],
      ].map(
        ([category, years, quote]): Rule => ({
          ...metadata(`relaxation-${category}`, 5, '5.2', String(quote)),
          type: 'relaxation',
          category: String(category),
          years: Number(years),
          conditions: ['Confirm entitlement to the published age relaxation'],
        }),
      ),
      {
        ...metadata(
          'degree',
          11,
          '8.4–8.5',
          'Bachelor’s Degree from a recognized University or equivalent.',
        ),
        type: 'qualification',
        level: 'bachelor',
        completedBy: '2024-08-01',
        equivalenceAllowed: true,
        resultAwaitedAllowed: false,
      },
      {
        ...metadata(
          'deadline',
          1,
          'Application schedule',
          '24-07-2024 (23:00)',
        ),
        type: 'date',
        event: 'Application deadline',
        date: '2024-07-24',
        time: '23:00',
        timezone: 'Asia/Kolkata',
        tentative: false,
      },
      {
        ...metadata(
          'dob-identity',
          6,
          '5.3',
          'Matriculation/Secondary Examination Certificate',
        ),
        type: 'identity',
        requirement:
          'Match application date of birth to the matriculation certificate.',
        matchAgainst: 'matriculation',
        requiredFields: ['dateOfBirth'],
      },
      {
        ...metadata(
          'name-identity',
          47,
          'Annexure III · 5(d)',
          'Fill in your name',
        ),
        type: 'identity',
        requirement:
          'Compare the registration name to the matriculation certificate.',
        matchAgainst: 'matriculation',
        requiredFields: ['name'],
        comparison: 'consistency',
      },
      {
        ...metadata('signature', 13, '9.6', 'JPEG/JPG format'),
        type: 'image',
        kind: 'signature',
        formats: ['JPEG'],
        minKB: 10,
        maxKB: 20,
      },
      {
        ...metadata('live-photo', 12, '9.3', 'capture a photograph'),
        type: 'unsupported',
        reason: 'unsupported',
        requirement:
          'Use the Commission’s live photo capture and confirm the framing and appearance requirements in the notice.',
      },
    ],
  },
];

export function ruleTitle(rule: Rule): string {
  if (
    'requirement' in rule &&
    rule.requirement?.trim() &&
    ![rule.type, 'manual requirement'].includes(
      rule.requirement.trim().toLowerCase(),
    )
  )
    return rule.requirement.trim();
  switch (rule.type) {
    case 'age':
      return 'Age eligibility';
    case 'relaxation':
      return 'Age relaxation for ' + rule.category;
    case 'qualification':
      return 'Educational qualification';
    case 'identity':
      return 'Match your identity details';
    case 'image':
      return {
        signature: 'Scanned signature',
        photo: 'Photograph',
        thumb: 'Thumb impression',
      }[rule.kind];
    case 'date':
      return rule.event.toLowerCase() === 'date'
        ? 'Application deadline'
        : rule.event;
    case 'experience':
      return 'Qualifying service and work history';
    case 'document':
      return rule.preparation?.liveCapture
        ? 'Upload your ' +
            rule.document.toLowerCase() +
            ' and take a live photo'
        : 'Prepare your ' + rule.document;
    case 'certificate':
      return 'Check your ' + rule.certificate + ' certificate';
    case 'declaration':
      return 'Confirm the application declaration';
    case 'fee':
      return 'Application fee';
    case 'unsupported':
      return 'Check the instructions on page ' + rule.evidence.page;
  }
}

export function pageLink(exam: Examination, evidence: Evidence) {
  const sourceUrl =
    exam.evidenceSources?.get(evidence.sourceDocumentId)?.sourceUrl ??
    (exam.version === undefined && evidence.sourceDocumentId === exam.id
      ? exam.sourceUrl
      : undefined);
  if (!sourceUrl) return;
  const url = new URL(sourceUrl);
  url.hash = 'page=' + evidence.page;
  return url.href;
}

const dateFormat = new Intl.DateTimeFormat('en-IN', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'Asia/Kolkata',
});

export function displayDate(date: string) {
  return dateFormat.format(new Date(date));
}

const deadlineFormat = new Intl.DateTimeFormat('en-IN', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
  timeZone: 'Asia/Kolkata',
  timeZoneName: 'short',
});

export function displayDeadline(date: string) {
  return deadlineFormat.format(new Date(date));
}

export function ruleSummary(rule: Rule): string {
  switch (rule.type) {
    case 'age':
      return `Age assessed on ${displayDate(rule.cutoffDate)}. See the cited age or birth-date limits.`;
    case 'relaxation':
      return `${rule.years} additional years on the upper age limit, subject to entitlement.`;
    case 'qualification':
      return rule.completedBy
        ? `Required level: ${rule.level}. Completion by ${displayDate(rule.completedBy)}.`
        : `Required level: ${rule.level}.`;
    case 'identity':
    case 'unsupported':
      return 'Read the cited passage for details.';
    case 'image':
      return (
        [
          rule.formats?.join(', '),
          rule.minKB === undefined ? undefined : `Minimum ${rule.minKB} KB`,
          rule.maxKB === undefined ? undefined : `Maximum ${rule.maxKB} KB`,
        ]
          .filter(Boolean)
          .join(' · ') || 'See the cited image constraints.'
      );
    case 'date':
      return [rule.date, rule.endDate, rule.time, rule.timezone]
        .filter(Boolean)
        .join(' · ');
    default:
      return 'See the official notice for the full requirement.';
  }
}
