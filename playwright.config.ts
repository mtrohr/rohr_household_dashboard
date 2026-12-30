import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e',
  workers: 1,
  reporter: 'list',
  use: { baseURL: 'http://127.0.0.1:18090', trace: 'off', hasTouch: true },
  webServer: {
    command: 'pnpm build && node e2e/server.mjs',
    url: 'http://127.0.0.1:18090/api/health',
    reuseExistingServer: false,
  },
});
