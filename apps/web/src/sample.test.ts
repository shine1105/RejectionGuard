import { test, expect } from 'bun:test';
import { confirmedApplicant, formPlan } from './preflight/form-plan';
import { examinations } from './preflight/catalog';
test('synthetic qualification passes through the same confirmed form adapter', () => {
  const form = new FormData();
  const rules = examinations[0].rules;
  const post = examinations[0].posts[0].code;
  const plan = formPlan(rules, post, []);
  const id = plan.qualifications[0].id;
  form.set('confirm', 'on');
  form.set('qualification:' + id, 'bachelor');
  form.set('degree:' + id, 'B.Sc');
  form.set('result:' + id, 'issued');
  expect(
    confirmedApplicant(form, plan, [], {}).qualifications?.[0].degreeName,
  ).toBe('B.Sc');
});
