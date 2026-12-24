import { expect, test } from 'bun:test';
import { app } from '../app';

for (const value of [undefined, 'false', 'TRUE', '0', '']) {
  test(
    'sync stays disabled with setting ' + JSON.stringify(value),
    async () => {
      const old = process.env.ALERTS_SYNC_ENABLED;
      try {
        if (value === undefined) delete process.env.ALERTS_SYNC_ENABLED;
        else process.env.ALERTS_SYNC_ENABLED = value;
        const response = await app.request('/api/v1/alerts/preferences');
        expect(response.status).toBe(403);
        expect(response.headers.get('cache-control')).toBe('no-store');
        expect(
          await (await app.request('/api/v1/alerts/config')).json(),
        ).toEqual({ syncEnabled: false, publicKey: null });
      } finally {
        if (old === undefined) delete process.env.ALERTS_SYNC_ENABLED;
        else process.env.ALERTS_SYNC_ENABLED = old;
      }
    },
  );
}
test('explicit opt-in enables credential checks independently of push', async () => {
  const old = process.env.ALERTS_SYNC_ENABLED;
  try {
    process.env.ALERTS_SYNC_ENABLED = 'true';
    expect(
      await (await app.request('/api/v1/alerts/config')).json(),
    ).toMatchObject({ syncEnabled: true });
    expect((await app.request('/api/v1/alerts/preferences')).status).toBe(401);
  } finally {
    if (old === undefined) delete process.env.ALERTS_SYNC_ENABLED;
    else process.env.ALERTS_SYNC_ENABLED = old;
  }
});
