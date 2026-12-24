import { expect, test } from 'bun:test';
import {
  confirmDocumentFields,
  extractDocumentFields,
  maskIdentifiers,
} from './index';

test('extracts only recognized unambiguous values and normalizes Indian dates', () => {
  expect(
    extractDocumentFields(
      [
        'Name: Asha Rao',
        'DOB: 4/5/2000',
        'Father’s name: Ravi Rao',
        'Category: OBC',
        'Degree: B.Sc.',
        'Marks: 477 / 500',
        'Issue date: 31/4/2024',
        'Passing year: 2020',
        'Valid until: 2027-03-31',
        'Phone: 1234567890',
      ].join('\n'),
    ),
  ).toEqual({
    name: 'Asha Rao',
    dateOfBirth: '2000-05-04',
    fatherName: 'Ravi Rao',
    category: 'OBC',
    qualification: 'B.Sc.',
    marks: '477 / 500',
    completionYear: '2020',
    validUntil: '2027-03-31',
  });
  expect(extractDocumentFields('Name: Anu Rao\nName: Asha Rao')).toEqual({});
  expect(extractDocumentFields('नाम: आशा राव\nபிறந்த தேதி: 4/5/2000')).toEqual({
    name: 'आशा राव',
    dateOfBirth: '2000-05-04',
  });
});

test('redacts labeled and unlabeled sensitive identifiers including OCR line breaks', () => {
  const raw =
    'Aadhaar: 1234 5678 9012\n१२३४ ५६७८\n९०१२\nABCDF1234K\nuser@example.test\nName: Asha Rao';
  const masked = maskIdentifiers(raw);
  for (const secret of ['1234', '१२३४', '९०१२', 'ABCDF', 'example.test'])
    expect(masked).not.toContain(secret);
  expect(extractDocumentFields(raw)).toEqual({ name: 'Asha Rao' });
  expect(extractDocumentFields('Name: Asha Rao 1234 5678 9012')).toEqual({});
});

test('requires explicit confirmation and validates edits without leaking invalid values', () => {
  expect(() => confirmDocumentFields({ name: 'Asha Rao' }, false)).toThrow(
    'Confirm',
  );
  expect(() => confirmDocumentFields({ name: '1234 5678 9012' }, true)).toThrow(
    'Check the name field.',
  );
  expect(() => confirmDocumentFields({}, true)).toThrow('Enter at least one');
  expect(
    confirmDocumentFields(
      { name: ' Asha Rao ', dateOfBirth: '4/5/2000' },
      true,
    ),
  ).toEqual({
    confirmed: true,
    fields: { name: 'Asha Rao', dateOfBirth: '2000-05-04' },
  });
});
