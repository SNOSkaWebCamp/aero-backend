import { defineConfig } from '@playwright/test';

const baseURL = 'http://127.0.0.1:5184';

export default defineConfig({
  testDir: './tests',
  testMatch: ['forms.spec.ts', 'session.spec.ts'],
  use: { baseURL },
  webServer: {
    command: 'pnpm dev:mock',
    url: baseURL,
    reuseExistingServer: !process.env.CI,
  },
});
