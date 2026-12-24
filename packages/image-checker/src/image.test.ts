import { expect, test } from 'bun:test';
import {
  classifyBackground,
  imageFormat,
  validateImage,
  type Picture,
} from './index';
import type { ImageRule } from '@rejectionguard/rule-schema';

const rule: ImageRule = {
  type: 'image',
  kind: 'photo',
  id: 'image-test',
  verified: true,
  reviewStatus: 'approved',
  confidence: 1,
  evidence: {
    sourceDocumentId: 'synthetic-photo',
    page: 5,
    quote: 'Synthetic image requirement.',
  },
  formats: ['JPEG'],
  minKB: 10,
  maxKB: 20,
  widthPx: 100,
  heightPx: 120,
  background: 'white',
  maxAgeMonths: 3,
};
const picture: Picture = {
  format: 'jpg',
  bytes: 10 * 1024,
  width: 100,
  height: 120,
  background: 'white',
};

test('actual format comes from file bytes rather than MIME or name', async () => {
  expect(
    await imageFormat(
      new Blob([new Uint8Array([255, 216, 255])], { type: 'image/png' }),
    ),
  ).toBe('jpg');
  expect(
    await imageFormat(
      new Blob([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])]),
    ),
  ).toBe('png');
  expect(await imageFormat(new Blob(['RIFF0000WEBP']))).toBe('webp');
  await expect(
    imageFormat(new Blob(['not an image'], { type: 'image/jpeg' })),
  ).rejects.toThrow('Choose a JPEG');
});

test('only sufficiently uniform opaque samples produce a color estimate', () => {
  expect(classifyBackground(new Uint8ClampedArray([255, 255, 255, 255]))).toBe(
    'white',
  );
  expect(classifyBackground(new Uint8ClampedArray([10, 12, 15, 255]))).toBe(
    'black',
  );
  expect(classifyBackground(new Uint8ClampedArray([10, 25, 150, 255]))).toBe(
    'blue',
  );
  expect(classifyBackground(new Uint8ClampedArray([255, 255, 255, 0]))).toBe(
    'uncertain',
  );
  expect(
    classifyBackground(
      new Uint8ClampedArray([255, 255, 255, 255, 0, 0, 0, 255]),
    ),
  ).toBe('uncertain');
});

test('applies only approved evidence-backed requirements and reviews uncertain readings', () => {
  expect(validateImage(rule, picture).map(({ status }) => status)).toEqual([
    'PASS',
    'PASS',
    'PASS',
    'PASS',
    'REVIEW',
  ]);
  const checks = validateImage(rule, {
    ...picture,
    format: 'webp',
    bytes: picture.bytes - 1,
    height: 100,
    background: 'uncertain',
  });
  expect(checks.map(({ status }) => status)).toEqual([
    'FAIL',
    'FAIL',
    'FAIL',
    'REVIEW',
    'REVIEW',
  ]);
  expect(checks.every(({ evidence }) => evidence?.page === 5)).toBe(true);
  expect(
    validateImage({ ...rule, reviewStatus: 'pending' }, picture).map(
      ({ status }) => status,
    ),
  ).toEqual(['REVIEW']);
});
