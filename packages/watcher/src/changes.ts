import type { Rule } from '@rejectionguard/rule-schema';
import { normalizeKey } from './model';

function semantic(rule: Rule) {
  const { id, evidence, verified, confidence, reviewStatus, ...fields } = rule;
  void id;
  void evidence;
  void verified;
  void confidence;
  void reviewStatus;
  return fields;
}

function subject(rule: Rule) {
  switch (rule.type) {
    case 'date':
      return normalizeKey(rule.event);
    case 'image':
      return rule.kind;
    case 'relaxation':
      return normalizeKey(rule.category);
    case 'qualification':
      return normalizeKey(rule.level);
    case 'certificate':
      return normalizeKey(rule.certificate);
    case 'document':
      return normalizeKey(rule.document);
    case 'identity':
      return normalizeKey(rule.matchAgainst ?? '');
    default:
      return '';
  }
}

function fingerprint(value: unknown): string {
  if (Array.isArray(value))
    return JSON.stringify(value.map(fingerprint).sort());
  if (value && typeof value === 'object')
    return JSON.stringify(
      Object.entries(value)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([key, field]) => [key, fingerprint(field)]),
    );
  return JSON.stringify(value);
}

export type RuleChange = {
  kind: 'added' | 'removed' | 'modified';
  before?: Rule;
  after?: Rule;
};

export function diffRules(previous: Rule[], current: Rule[]): RuleChange[] {
  const groups = new Map<string, { before: Rule[]; after: Rule[] }>();
  function group(rules: Rule[], side: 'before' | 'after') {
    for (const rule of rules) {
      const key = JSON.stringify([
        rule.type,
        rule.postCode ?? '',
        subject(rule),
      ]);
      const entries = groups.get(key) ?? { before: [], after: [] };
      entries[side].push(rule);
      groups.set(key, entries);
    }
  }
  group(previous, 'before');
  group(current, 'after');
  const changes: RuleChange[] = [];
  for (const [, { before, after }] of [...groups].sort(([left], [right]) =>
    left.localeCompare(right),
  )) {
    const unmatched = [...after];
    const removed = before.filter((rule) => {
      const key = fingerprint(semantic(rule));
      const match = unmatched.findIndex(
        (next) => fingerprint(semantic(next)) === key,
      );
      if (match < 0) return true;
      unmatched.splice(match, 1);
      return false;
    });
    if (removed.length === 1 && unmatched.length === 1)
      changes.push({
        kind: 'modified',
        before: removed[0],
        after: unmatched[0],
      });
    else {
      changes.push(
        ...removed.map(
          (rule): RuleChange => ({ kind: 'removed', before: rule }),
        ),
      );
      changes.push(
        ...unmatched.map(
          (rule): RuleChange => ({ kind: 'added', after: rule }),
        ),
      );
    }
  }
  return changes;
}
