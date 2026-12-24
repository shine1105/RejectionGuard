import { expect, test, type Page } from '@playwright/test';

async function image(page: Page) {
  const data = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 960;
    canvas.height = 240;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = 'white';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = 'black';
    ctx.font = '44px Arial';
    ctx.fillText('Name: Mira Synthetic', 40, 90);
    ctx.fillText('DOB: 01/02/2000', 40, 170);
    return canvas.toDataURL('image/png').split(',')[1];
  });
  return {
    name: 'synthetic-private.png',
    mimeType: 'image/png',
    buffer: Buffer.from(data, 'base64'),
  };
}

test('local OCR suggests fields without posting the image', async ({
  page,
  baseURL,
}) => {
  const unexpected: string[] = [];
  page.on('request', (r) => {
    if (
      r.url().startsWith('http') &&
      (new URL(r.url()).origin !== baseURL ||
        r.method() !== 'GET' ||
        r.url().includes('Synthetic'))
    )
      unexpected.push(r.url());
  });
  await page.goto('/');
  await page.getByText('Document and image tools', { exact: true }).click();
  await page
    .getByLabel('PDF or document image')
    .setInputFiles(await image(page));
  await page.getByRole('button', { name: 'Read fields' }).click();
  await expect(
    page.getByText('Check the suggested fields against your document.'),
  ).toBeVisible({ timeout: 20000 });
  await expect(
    page.getByRole('button', { name: 'Confirm against original' }),
  ).toBeEnabled();
  expect(unexpected).toEqual([]);
});

test('vault limits identity files to the session, encrypts originals, rejects duplicates and deletes locally', async ({
  page,
}) => {
  await page.goto('/#vault');
  await page.getByLabel('Vault passphrase').fill('synthetic vault password');
  await page.getByText('Create vault', { exact: true }).click();
  const file = await image(page);
  await page.getByLabel('Document file').setInputFiles(file);
  const kind = page.getByRole('combobox', { name: 'Document type' });
  await kind.selectOption('identity');
  await page.getByText('Inspect locally', { exact: true }).click();
  await expect(
    page.getByText(/Sensitive identity documents are available/),
  ).toBeVisible();
  await expect(page.getByText('Save encrypted original')).toHaveCount(0);
  await kind.selectOption('signature');
  await page.getByText('Inspect locally', { exact: true }).click();
  const save = page.getByText('Save encrypted original');
  await expect(save).toBeDisabled();
  await page.getByLabel(/I want to save/).check();
  await save.click();
  await expect(
    page.getByText('Original saved in the encrypted vault.'),
  ).toBeVisible();
  const storage = await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve) => {
      const open = indexedDB.open('rejectionguard-vault');
      open.onsuccess = () => resolve(open.result);
    });
    const query = db.transaction('originals').objectStore('originals').getAll();
    return await new Promise((resolve) => {
      query.onsuccess = () => {
        const item = query.result[0];
        db.close();
        resolve({
          count: query.result.length,
          keys: Object.keys(item).sort(),
          readable: new TextDecoder()
            .decode(item.data)
            .includes('synthetic-private.png'),
        });
      };
    });
  });
  expect(storage).toEqual({
    count: 1,
    keys: ['data', 'id', 'iv'],
    readable: false,
  });
  await page.getByLabel(/I want to save/).check();
  await save.click();
  await expect(page.getByText(/original is already saved/)).toBeVisible();
  await page.getByText('Preview ' + file.name).click();
  await expect(page.getByText('Close preview')).toBeVisible();
  await page.getByText('Delete ' + file.name).click();
  await page.getByText('Confirm deletion').click();
  await expect(page.getByText('No saved originals.')).toBeVisible();
});
