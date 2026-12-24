import { defineConfig } from '@playwright/test';

const baseURL = 'http://127.0.0.1:4197';
export default defineConfig({
  testDir: './tests/browser',
  testMatch: '**/*.e2e.ts',
  use: { baseURL, browserName: 'chromium' },
  workers: 2,
  projects: [
    { name: 'desktop', use: { viewport: { width: 1280, height: 860 } } },
    {
      name: 'mobile',
      use: {
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
      },
    },
  ],
  webServer: {
    command: 'bun apps/api/src/index.ts',
    env: {
      PORT: '4197',
      HOST: '127.0.0.1',
      WEB_ROOT: 'apps/web/dist',
      WATCHER_DB_PATH: ':memory:',
      ALERTS_DB_PATH: ':memory:',
      ALERTS_SYNC_ENABLED: 'false',
    },
    url: baseURL + '/health',
    reuseExistingServer: false,
  },
});
