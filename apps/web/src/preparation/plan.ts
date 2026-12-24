import { ruleTitle } from '../preflight/catalog';
import type {
  CheckResult,
  DocumentPreparation,
  Evidence,
  Rule,
} from '@rejectionguard/rule-schema';

export type Requirement = {
  id: string;
  title: string;
  evidence: Evidence;
  constraints: DocumentPreparation;
  reviewReasons: string[];
};

const imageMimes: Record<string, string> = {
  jpeg: 'image/jpeg',
  jpg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
};

export function preparationPlan(rules: Rule[], post: string) {
  const requirements: Requirement[] = [];
  const manual: { title: string; evidence: Evidence }[] = [];
  for (const rule of rules) {
    if (rule.postCode && rule.postCode !== post) continue;
    if (!rule.verified || rule.reviewStatus !== 'approved') {
      manual.push({
        title: 'Check the notice: ' + ruleTitle(rule),
        evidence: rule.evidence,
      });
      continue;
    }
    if (rule.type === 'image') {
      requirements.push({
        id: rule.id,
        title: rule.kind,
        evidence: rule.evidence,
        reviewReasons: [],
        constraints: {
          kind: rule.kind,
          mimeTypes: rule.formats?.map((value) => {
            const format = value
              .trim()
              .toLowerCase()
              .replace(/^image\/|^\./u, '');
            return imageMimes[format] ?? value;
          }),
          minBytes:
            rule.minKB === undefined ? undefined : Math.ceil(rule.minKB * 1024),
          maxBytes:
            rule.maxKB === undefined
              ? undefined
              : Math.floor(rule.maxKB * 1024),
          widthPx: rule.widthPx,
          heightPx: rule.heightPx,
          background: rule.background,
          maxAgeMonths: rule.maxAgeMonths,
        },
      });
    } else if (rule.type === 'document' && rule.preparation) {
      requirements.push({
        id: rule.id,
        title: rule.document,
        evidence: rule.evidence,
        constraints: rule.preparation,
        reviewReasons: [
          ...(rule.applicableCategories?.length
            ? [
                'Confirm which reservation categories make this document applicable.',
              ]
            : []),
          ...(rule.preparation.conditions ?? []),
        ],
      });
    } else if (rule.type === 'document' || rule.type === 'unsupported') {
      manual.push({
        title:
          rule.type === 'unsupported'
            ? rule.requirement
            : (rule.requirement ?? rule.document),
        evidence: rule.evidence,
      });
    }
  }
  return { requirements, manual };
}

export type Measurements = {
  mime: string;
  extension: string;
  bytes: number;
  width?: number;
  height?: number;
  background?: string;
  pages?: number;
  dpi?: number;
};

export function assessOutput(requirement: Requirement, measured: Measurements) {
  const rule = requirement.constraints;
  const review = [...requirement.reviewReasons];
  const issues: string[] = [];
  if (rule.liveCapture)
    review.push('Complete mandatory live capture on the official portal.');
  if (rule.maxAgeMonths)
    review.push(
      'Confirm the photograph is no more than ' +
        rule.maxAgeMonths +
        ' months old.',
    );
  if (rule.dpi !== undefined && measured.dpi === undefined)
    review.push('Confirm the required DPI using the official instructions.');
  const allowedMime = rule.mimeTypes?.map((value) =>
    value.toLowerCase().trim(),
  );
  const allowedExtension = rule.extensions?.map((value) =>
    value.toLowerCase().trim().replace(/^\./u, ''),
  );
  if (allowedMime && !allowedMime.includes(measured.mime))
    issues.push('File type is outside the allowed list.');
  if (allowedExtension && !allowedExtension.includes(measured.extension))
    issues.push('File extension is outside the allowed list.');
  if (rule.minBytes !== undefined && measured.bytes < rule.minBytes)
    issues.push('File is smaller than the published minimum.');
  if (rule.maxBytes !== undefined && measured.bytes > rule.maxBytes)
    issues.push('File exceeds the published maximum.');
  if (rule.widthPx !== undefined && measured.width !== rule.widthPx)
    issues.push('Width differs from the published requirement.');
  if (rule.heightPx !== undefined && measured.height !== rule.heightPx)
    issues.push('Height differs from the published requirement.');
  if (
    rule.aspectRatio &&
    (!measured.width ||
      !measured.height ||
      BigInt(measured.width) * BigInt(rule.aspectRatio.height) !==
        BigInt(measured.height) * BigInt(rule.aspectRatio.width))
  )
    issues.push('Image aspect ratio differs from the published requirement.');
  if (
    (rule.minPages !== undefined || rule.maxPages !== undefined) &&
    measured.pages === undefined
  )
    review.push('Confirm the page count.');
  if (
    measured.pages !== undefined &&
    (measured.pages < (rule.minPages ?? 0) ||
      measured.pages > (rule.maxPages ?? Infinity))
  )
    issues.push('Page count is outside the published range.');
  if (
    rule.dpi !== undefined &&
    measured.dpi !== undefined &&
    measured.dpi !== rule.dpi
  )
    issues.push('DPI differs from the published requirement.');
  if (
    rule.background &&
    measured.background !== rule.background.trim().toLowerCase()
  )
    review.push('Background requires visual confirmation.');
  return {
    status: issues.length
      ? ('FAIL' as const)
      : review.length
        ? ('REVIEW' as const)
        : ('PASS' as const),
    notes: [...issues, ...review],
  };
}

export function linkedCertificateStatus(
  requirement: Requirement,
  rules: Rule[],
  post: string,
  checks: CheckResult[] = [],
) {
  const id = requirement.constraints.certificateRuleId;
  if (!id) return;
  const applicable = rules.some(
    (rule) =>
      rule.id === id &&
      rule.type === 'certificate' &&
      rule.verified &&
      rule.reviewStatus === 'approved' &&
      (!rule.postCode || rule.postCode === post),
  );
  return (
    (applicable
      ? checks.find(
          (check) => check.ruleId === id && check.check === 'certificate',
        )?.status
      : undefined) ?? 'REVIEW'
  );
}
