import { expect, test } from 'bun:test';
import { ruleSchema } from '@rejectionguard/rule-schema';
import { makeZip } from './zip';
import { imageDpi } from './density';
import { assessOutput, preparationPlan } from './plan';

const evidence = {
  sourceDocumentId: 'synthetic',
  page: 2,
  quote: 'Synthetic signature instructions.',
};
const base = {
  id: 'signature',
  type: 'document',
  document: 'Signature',
  evidence,
  verified: true,
  reviewStatus: 'approved',
  confidence: 1,
};
const signature = ruleSchema.parse({
  ...base,
  postCode: 'assistant',
  preparation: {
    kind: 'signature',
    mimeTypes: ['image/jpeg'],
    extensions: ['.jpg'],
    minBytes: 500,
    maxBytes: 1000,
    aspectRatio: { width: 2, height: 1 },
  },
});
const output = {
  mime: 'image/jpeg',
  extension: 'jpg',
  bytes: 500,
  width: 100,
  height: 50,
};

test('preparation plan selects approved rules for one post and checks exact measurements', () => {
  const [requirement] = preparationPlan([signature], 'assistant').requirements;
  expect(preparationPlan([signature], 'clerk').requirements).toHaveLength(0);
  expect(
    preparationPlan([{ ...signature, verified: false }], 'assistant').manual,
  ).toHaveLength(1);
  expect(assessOutput(requirement, output).status).toBe('PASS');
  expect(
    assessOutput(requirement, { ...output, height: 51, bytes: 499 }).status,
  ).toBe('FAIL');
  expect(
    assessOutput(requirement, { ...output, extension: 'jpeg' }).status,
  ).toBe('FAIL');
});

test('live capture, unknown DPI and unresolved conditions prevent an automatic pass', () => {
  const typed = ruleSchema.parse({
    ...base,
    applicableCategories: ['obc'],
    preparation: {
      kind: 'photo',
      liveCapture: true,
      dpi: 300,
      conditions: ['Verify the special condition.'],
    },
  });
  const [requirement] = preparationPlan([typed], '').requirements;
  const result = assessOutput(requirement, output);
  expect(result.status).toBe('REVIEW');
  expect(result.notes).toHaveLength(4);
  expect(() =>
    ruleSchema.parse({
      ...base,
      preparation: { kind: 'other', minPages: 3, maxPages: 1 },
    }),
  ).toThrow();
});

test('DPI detection reads bounded PNG density and JPEG JFIF density', () => {
  const png = new Uint8Array(29);
  const p = new DataView(png.buffer);
  p.setUint32(8, 9);
  p.setUint32(12, 0x70485973);
  p.setUint32(16, 11811);
  p.setUint32(20, 11811);
  png[24] = 1;
  expect(imageDpi(png, 'image/png')).toBe(300);
  expect(imageDpi(png.slice(0, 21), 'image/png')).toBeUndefined();
  const jpeg = new Uint8Array([
    255, 216, 255, 224, 0, 16, 74, 70, 73, 70, 0, 1, 2, 1, 1, 44, 1, 44, 0, 0,
  ]);
  expect(imageDpi(jpeg, 'image/jpeg')).toBe(300);
  expect(imageDpi(jpeg, 'image/webp')).toBeUndefined();
});

test('ZIP uses standard CRC32 and rejects duplicated or unsafe names', async () => {
  const blob = new Blob(['123456789']);
  const zip = await makeZip([{ name: 'fixture.txt', blob }]);
  const view = new DataView(await zip.arrayBuffer());
  expect(view.getUint32(0, true)).toBe(0x04034b50);
  expect(view.getUint32(14, true)).toBe(0xcbf43926);
  expect(view.getUint32(view.byteLength - 22, true)).toBe(0x06054b50);
  await expect(makeZip([{ name: '../fixture.txt', blob }])).rejects.toThrow(
    'unsafe',
  );
  await expect(
    makeZip([
      { name: 'fixture.txt', blob },
      { name: 'fixture.txt', blob },
    ]),
  ).rejects.toThrow('duplicate');
});
