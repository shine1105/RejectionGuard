import { test, expect, type Page } from '@playwright/test';

async function details(page: Page) {
  await page.goto('/');
  await page.getByRole('button', { name: 'View examination' }).click();
  await expect(
    page.getByRole('heading', { name: 'Choose a post' }),
  ).toBeVisible();
}

test('catalog searches and recovers from an empty published database', async ({
  page,
}) => {
  await page.goto('/');
  await expect(page.getByText('1 available')).toBeVisible();
  const search = page.getByLabel('Search examinations');
  await search.fill('missing-synthetic-exam');
  await expect(
    page.getByText('No examinations match these filters.'),
  ).toBeVisible();
  await search.fill('SSC');
  await expect(
    page.getByRole('button', { name: 'View examination' }),
  ).toBeVisible();
});

test('synthetic preflight and signature processing stay in the browser', async ({
  page,
}) => {
  await details(page);
  await page.getByText('Start preflight').click();
  const name = page.getByLabel('Application name');
  await expect(name).toHaveValue('');
  const requests: string[] = [];
  page.on('request', (request) => {
    if (/^https?:/.test(request.url()))
      requests.push(request.method() + ' ' + request.url());
  });
  await name.fill('Mira Synthetic');
  await page.getByLabel('Application date of birth').fill('2000-02-01');
  await page.getByLabel('Reservation category').selectOption('ur');
  await page
    .getByLabel('Highest relevant qualification')
    .selectOption('bachelor');
  await page.getByLabel('Qualification completion date').fill('2022-01-01');
  await page.getByLabel(/I checked these details against/).check();
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByLabel('Matriculation name').fill('Mira Synthetic');
  await page.getByLabel('Matriculation date of birth').fill('2000-02-01');
  await page.getByLabel(/I checked these details on/).check();
  await page.getByText('Use confirmed certificate details').click();
  await page.getByRole('button', { name: 'Continue' }).click();
  const png = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 160;
    canvas.height = 60;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = 'white';
    ctx.fillRect(0, 0, 160, 60);
    ctx.fillStyle = 'black';
    ctx.fillText('Synthetic', 8, 35);
    return canvas.toDataURL().split(',')[1];
  });
  await page.getByLabel('Scanned signature').setInputFiles({
    name: 'synthetic.png',
    mimeType: 'image/png',
    buffer: Buffer.from(png, 'base64'),
  });
  await expect(page.getByText(/Measured signature/)).toBeVisible();
  await page.getByText('Run preflight').click();
  await expect(
    page.getByRole('heading', { name: 'Preflight report' }),
  ).toBeVisible();
  await expect(page.getByText('Print or save PDF')).toBeVisible();
  expect(requests).toEqual([]);
});

test('vault locks and rejects a wrong passphrase', async ({ page }) => {
  await page.goto('/#vault');
  const pass = page.getByLabel('Vault passphrase');
  await pass.fill('synthetic-passphrase');
  await page.getByText('Create vault', { exact: true }).click();
  await page.getByText('Lock vault', { exact: true }).click();
  await pass.fill('incorrect-passphrase');
  await page.getByText('Unlock vault', { exact: true }).click();
  await expect(page.getByText(/did not unlock/)).toBeVisible();
  await pass.fill('synthetic-passphrase');
  await page.getByText('Unlock vault', { exact: true }).click();
  await expect(page.getByText('Lock vault', { exact: true })).toBeVisible();
});

test('ExamReady provides a checklist and a local report before preflight', async ({
  page,
}) => {
  await details(page);
  await page.getByText('Prepare documents', { exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'ExamReady Kit' }),
  ).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Document checklist' }),
  ).toBeVisible();
  const download = page.waitForEvent('download');
  await page.getByText('Download preflight report').click();
  expect(await (await download).failure()).toBeNull();
});

test('local OCR and PDF resources load with sync disabled', async ({
  request,
}) => {
  for (const path of [
    'ocr/eng.traineddata.gz',
    'ocr/tam.traineddata.gz',
    'ocr/hin.traineddata.gz',
    'face/blaze_face_short_range.tflite',
    'pdf/pdf.worker.min.mjs',
  ]) {
    const response = await request.head('/local-runtime/' + path);
    expect(response.status()).toBe(200);
    expect(Number(response.headers()['content-length'])).toBeGreaterThan(0);
  }
  expect((await request.get('/api/v1/alerts/preferences')).status()).toBe(403);
});

test('disabled sync leaves local watchlists usable after reload', async ({
  page,
}) => {
  await page.goto('/#alerts');
  await expect(page.getByText(/Sync is unavailable/)).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Create sync key' }),
  ).toHaveCount(0);
  await page.getByRole('button', { name: 'Add to watchlist' }).click();
  await page.reload();
  await expect(
    page.getByRole('button', { name: 'Remove from watchlist' }),
  ).toBeVisible();
});
