import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: '.',
  testMatch: /qa-comprehensive\.spec\.js/,
  timeout: 240000,
  expect: {
    timeout: 15000,
  },
  retries: 0,
  use: {
    baseURL: 'http://127.0.0.1:5175',
    headless: false,
    launchOptions: {
      slowMo: 120,
    },
    viewport: { width: 1366, height: 768 },
    screenshot: 'only-on-failure',
  },
});
