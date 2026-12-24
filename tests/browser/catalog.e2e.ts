import { expect, test } from '@playwright/test';
import type { Notification } from '@rejectionguard/rule-schema';

function fixture(version: number): Notification {
  return {
    id: 'synthetic-v' + version,
    authority: 'IBPS',
    title: 'Synthetic published test',
    examinationCode: 'synthetic-2027',
    year: 2027,
    sourceUrl: 'https://example.test/notice.pdf',
    pdfHash: 'a'.repeat(64),
    publicationDate: '2027-07-01',
    version,
    amendmentIds: [],
    posts: [{ code: 'A', title: 'Synthetic post' }],
    rules: [
      {
        id: 'age',
        type: 'age',
        minAge: 18,
        maxAge: 30,
        cutoffDate: '2027-07-01',
        verified: true,
        confidence: 1,
        reviewStatus: 'approved',
        evidence: {
          sourceDocumentId: 'synthetic-source',
          page: 3,
          quote: 'Ages 18 to 30.',
        },
      },
    ],
  };
}

test('unreviewed catalogs cannot displace the archived fallback', async ({
  page,
}) => {
  const notification = fixture(1);
  notification.rules[0].reviewStatus = 'pending';
  await page.route('**/api/v1/exams', (r) =>
    r.fulfill({ json: [{ examId: 'test', notification }] }),
  );
  await page.goto('/');
  await expect(
    page.getByText(/Published examinations could not be loaded/),
  ).toBeVisible();
  await expect(page.getByText(notification.title)).toHaveCount(0);
  await expect(page.getByText('View examination')).toBeVisible();
});

test('published evidence and rule version are pinned until an explicit update', async ({
  page,
}) => {
  let version = 1;
  await page.route('**/api/v1/exams', (r) =>
    r.fulfill({ json: [{ examId: 'test', notification: fixture(version) }] }),
  );
  await page.route('**/api/v1/documents/synthetic-source', (r) =>
    r.fulfill({
      json: {
        id: 'synthetic-source',
        title: 'Synthetic PDF',
        sourceUrl: fixture(1).sourceUrl,
        authority: 'IBPS',
      },
    }),
  );
  await page.goto('/');
  await page
    .locator('article')
    .filter({ hasText: 'Synthetic published test' })
    .getByText('View examination')
    .click();
  await expect(page.getByText('Pinned rule version')).toBeVisible();
  await page.locator('summary').filter({ hasText: 'Page 3' }).first().click();
  await expect(
    page.getByRole('link', { name: 'Open official PDF at page 3' }),
  ).toHaveAttribute('href', 'https://example.test/notice.pdf#page=3');
  await page.getByText('Prepare documents', { exact: true }).click();
  version = 2;
  await page.getByText('Check for revised rules').click();
  await expect(page.getByText('Open version 2 to regenerate')).toBeVisible();
  await page.getByText('Open version 2 to regenerate').click();
  await expect(page.getByText(/Version 2/)).toBeVisible();
});

test('signature input rejects corrupt bytes and separates a synthetic format failure from a background estimate', async ({
  page,
}) => {
  const notification = fixture(1);
  notification.rules = [
    {
      id: 'signature',
      type: 'image',
      kind: 'signature',
      background: 'white',
      formats: ['jpg'],
      verified: true,
      reviewStatus: 'approved',
      confidence: 1,
      evidence: {
        sourceDocumentId: 'synthetic-source',
        page: 4,
        quote: 'Synthetic fixture only. JPEG on white.',
      },
    },
  ];
  await page.route('**/api/v1/exams', (route) =>
    route.fulfill({ json: [{ examId: 'test', notification }] }),
  );
  await page.route('**/api/v1/documents/synthetic-source', (route) =>
    route.fulfill({
      json: {
        id: 'synthetic-source',
        title: 'Synthetic PDF',
        sourceUrl: notification.sourceUrl,
        authority: 'IBPS',
      },
    }),
  );
  await page.goto('/');
  await page
    .locator('article')
    .filter({ hasText: notification.title })
    .getByText('View examination')
    .click();
  await page.getByText('Start preflight').click();
  const input = page.getByLabel('Scanned signature');
  await input.setInputFiles({
    name: 'invalid.jpg',
    mimeType: 'image/jpeg',
    buffer: Buffer.from('synthetic bad image'),
  });
  await expect(page.getByRole('alert')).toContainText('JPEG');
  const png = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.getContext('2d')!.fillRect(0, 0, 300, 150);
    return canvas.toDataURL().split(',')[1];
  });
  await input.setInputFiles({
    name: 'sample.png',
    mimeType: 'image/png',
    buffer: Buffer.from(png, 'base64'),
  });
  await expect(
    page.getByText('Scanned signature measured locally.'),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Run preflight' }).click();
  await expect(
    page.locator('article').filter({ hasText: 'Detected PNG' }),
  ).toContainText('FAIL');
  await expect(
    page.locator('article').filter({ hasText: 'Background estimate' }),
  ).toContainText('REVIEW');
});

test('automatic catalog retries only on failure and keeps the search', async ({
  page,
}) => {
  let offline = true;
  await page.route('**/api/v1/exams', (r) =>
    offline
      ? r.fulfill({ status: 503 })
      : r.fulfill({ json: [{ examId: 'test', notification: fixture(1) }] }),
  );
  await page.goto('/');
  await expect(page.getByText('Load published examinations')).toHaveCount(0);
  const retry = page.getByRole('button', { name: 'Retry', exact: true });
  await expect(retry).toBeVisible();
  await page.getByLabel('Search examinations').fill('Synthetic');
  offline = false;
  await retry.click();
  await expect(page.getByText('Synthetic published test')).toBeVisible();
  await expect(retry).toHaveCount(0);
  await expect(page.getByLabel('Search examinations')).toHaveValue('Synthetic');
});

test('qualification, service and manual confirmations stay scoped to the report', async ({
  page,
}) => {
  const notification = fixture(1);
  const meta = {
    verified: true,
    reviewStatus: 'approved' as const,
    confidence: 1,
    evidence: notification.rules[0].evidence,
  };
  notification.rules = [
    { ...meta, id: 'degree', type: 'qualification', level: 'bachelor' },
    {
      ...meta,
      id: 'experience',
      type: 'experience',
      requirement: 'Confirm your service record',
      minMonths: 48,
      completedBy: '2026-01-01',
    },
    {
      ...meta,
      id: 'document',
      type: 'document',
      document: 'Photograph',
      requirement: 'Bring two photographs',
    },
    {
      ...meta,
      id: 'extra',
      type: 'unsupported',
      reason: 'unsupported',
      requirement: 'Check departmental clearance',
    },
  ];
  await page.route('**/api/v1/exams', (r) =>
    r.fulfill({ json: [{ examId: 'test', notification }] }),
  );
  await page.route('**/api/v1/documents/*', (r) =>
    r.fulfill({
      json: {
        id: 'synthetic-source',
        authority: 'IBPS',
        sourceUrl: notification.sourceUrl,
        title: 'Synthetic source',
      },
    }),
  );
  await page.goto('/exams/test');
  await expect(
    page.getByText(/We can check some requirements automatically/),
  ).toBeVisible();
  await page.getByText('Start preflight').click();
  await expect(page).toHaveURL(/\/exams\/synthetic-2027\/preflight$/);
  await page.reload();
  const level = page.getByLabel('Qualification held');
  await expect(level.locator('option')).toHaveText([
    'Choose a level or leave for review',
    '10th',
    '12th',
    'Diploma',
    "Bachelor's",
    "Master's",
    'Doctorate',
  ]);
  await level.selectOption('bachelor');
  const degree = page.getByLabel('Degree name (optional)');
  const years = page.getByLabel('Years of service');
  await years.fill('4');
  for (const name of ['B.Sc', 'B.A', 'B.Tech']) {
    await degree.fill(name);
    await page.getByLabel(/I checked the details/).check();
    await page.getByText('Run preflight').click();
    await expect(page).toHaveURL(/\/exams\/synthetic-2027\/report$/);
    await expect(
      page.getByRole('heading', { name: 'Automatic checks' }),
    ).toBeVisible();
    await expect(
      page
        .locator('.rg-result')
        .filter({ hasText: 'Educational qualification' }),
    ).toContainText('PASS');
    await expect(
      page
        .locator('.rg-result')
        .filter({ hasText: 'Length of qualifying service' }),
    ).toContainText('PASS');
    if (name !== 'B.Tech') await page.getByText('Edit and recheck').click();
  }
  await expect(
    page.getByRole('heading', { name: 'Confirm these yourself' }),
  ).toBeVisible();
  await expect(
    page.getByRole('heading', {
      name: /^(experience|document|Manual requirement)$/i,
    }),
  ).toHaveCount(0);
  const box = page.getByLabel('Bring two photographs');
  await box.check();
  await expect(page.getByText(/1 of 4 confirmed/)).toBeVisible();
  await expect(page.locator('.rg-report header .rg-status')).toHaveText(
    'REVIEW',
  );
  await page.goBack();
  await expect(degree).toHaveValue('B.Tech');
  await page.goForward();
  await expect(box).toBeChecked();
  expect(
    await page.evaluate(() => JSON.stringify(history.state)),
  ).not.toContain('B.Tech');
  await page.reload();
  await expect(page.getByText(/Restored summary/)).toBeVisible();
  await expect(box).not.toBeChecked();
  await expect(
    page
      .locator('.rg-result')
      .filter({ hasText: 'Length of qualifying service' }),
  ).toContainText('PASS');
  await expect(page.getByText(/48 months/)).toHaveCount(0);
  await page.getByText('Start preflight').click();
  await expect(degree).toHaveValue('');
  await years.fill('3');
  await page.getByLabel('Additional months').selectOption('11');
  await page.getByLabel(/I checked the details/).check();
  await page.getByText('Run preflight').click();
  await expect(box).not.toBeChecked();
  await expect(
    page
      .locator('.rg-result')
      .filter({ hasText: 'Length of qualifying service' }),
  ).toContainText('FAIL');
});

test('profile comparisons send no requests', async ({ page }) => {
  await page.addInitScript(() =>
    localStorage.setItem(
      'rg-eligibility-profile',
      JSON.stringify({
        dateOfBirth: '2001-01-01',
        category: 'ur',
        serviceYears: 5,
        qualification: 'bachelor',
      }),
    ),
  );
  await page.route('**/api/v1/exams', (r) =>
    r.fulfill({ json: [{ examId: 'test', notification: fixture(1) }] }),
  );
  await page.goto('/');
  const button = page.getByText('Check all exams');
  await expect(button).toBeEnabled();
  const requests: string[] = [];
  page.on('request', (r) => requests.push(r.url()));
  await button.click();
  await expect(page.getByText('Eligible (1)', { exact: true })).toBeVisible();
  expect(requests).toEqual([]);
});

test('timeline shows before and after with cited pages', async ({ page }) => {
  const original = fixture(1),
    newer = fixture(2);
  const before = original.rules[0],
    after = {
      ...before,
      minAge: 21,
      evidence: { ...before.evidence, page: 7 },
    };
  newer.rules = [after];
  await page.route('**/api/v1/exams', (r) =>
    r.fulfill({ json: [{ examId: 'test', notification: newer }] }),
  );
  await page.route('**/api/v1/documents/*', (r) =>
    r.fulfill({
      json: {
        id: 'synthetic-source',
        authority: 'IBPS',
        sourceUrl: original.sourceUrl,
        title: 'Synthetic source',
      },
    }),
  );
  await page.route('**/api/v1/exams/test/changes', (r) =>
    r.fulfill({
      json: [
        { notification: original, version: 1, changes: [] },
        { notification: newer, version: 2, changes: [{ before, after }] },
      ],
    }),
  );
  await page.goto('/exams/test');
  const details = page.locator('details').filter({ hasText: 'Version 2 ·' });
  await details.locator('summary').click();
  await expect(details).toContainText('min age · 18');
  await expect(details).toContainText('min age · 21');
  for (const n of [3, 7])
    await expect(details.getByText('Page ' + n)).toHaveAttribute(
      'href',
      original.sourceUrl + '#page=' + n,
    );
});

test('sample preflight runs immediately and clears independently of the profile', async ({
  page,
}) => {
  const n = fixture(1);
  await page.route('**/api/v1/exams', (r) =>
    r.fulfill({ json: [{ examId: 'test', notification: n }] }),
  );
  await page.route('**/api/v1/documents/*', (r) => r.fulfill({ status: 404 }));
  for (const id of ['test', 'ssc-cgl-2024-original']) {
    await page.goto('/exams/' + id);
    await page.getByText('Try with sample applicant').click();
    await expect(
      page.getByText('Sample applicant · Synthetic data'),
    ).toBeVisible();
    await expect(
      page.getByRole('heading', { name: 'Preflight report' }),
    ).toBeVisible();
    await page.getByText('Edit and recheck').click();
    await expect(page.getByLabel('Application date of birth')).toHaveValue(
      '1995-01-02',
    );
    await page.getByText('Start with a blank form').click();
    await expect(page.getByLabel('Application date of birth')).toHaveValue('');
  }
});

test('old hash and long ID links resolve to the version-independent slug', async ({
  page,
}) => {
  const original = 'upsc-' + 'a'.repeat(64);
  await page.route('**/api/v1/exams', (r) =>
    r.fulfill({ json: [{ examId: original, notification: fixture(1) }] }),
  );
  await page.route('**/api/v1/documents/*', (r) => r.fulfill({ status: 404 }));
  for (const prefix of ['/#/exams/', '/exams/']) {
    await page.goto(prefix + original + '/preflight');
    await expect(page).toHaveURL(/synthetic-2027\/preflight$/);
    await page.reload();
    await expect(page.getByText('Run preflight')).toBeVisible();
  }
});

test('calendar, download and published verification routes', async ({
  page,
}) => {
  const n = fixture(1);
  await page.route('**/api/v1/exams', (r) =>
    r.fulfill({ json: [{ examId: 'test', notification: n }] }),
  );
  await page.route('**/api/v1/calendar', (r) =>
    r.fulfill({
      json: [
        {
          title: 'Mock notice',
          date: '2027-07-01',
          kind: 'exam',
          tentative: true,
        },
      ],
    }),
  );
  await page.goto('/calendar');
  await expect(page.getByText('July 2027')).toBeVisible();
  await expect(page.getByText('Tentative')).toBeVisible();
  await page.goto('/how-we-verify');
  await expect(page.getByText('100%')).toBeVisible();
  await page.goto('/');
  const download = page.waitForEvent('download');
  await page.getByText('Add to calendar').click();
  expect((await download).suggestedFilename()).toBe('exam-dates.ics');
});
