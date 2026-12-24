import { expect, test } from 'bun:test';
import { app } from './app';

test('GET /health returns the API liveness response', async () => {
  const response = await app.request('/health');
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ status: 'ok' });
});
