import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  testIgnore: /qa-comprehensive\.spec\.js/,
  timeout: 90000,
  retries: 0,
  use: {
    baseURL: 'http://127.0.0.1:5174',
    headless: true,
    viewport: { width: 1280, height: 800 },
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
  webServer: [
    {
      command: 'node e2e/e2eServer.mjs',
      url: 'http://127.0.0.1:5001/api/health',
      env: {
        CLIENT_URL: 'http://127.0.0.1:5174',
        NODE_ENV: 'development',
        RAZORPAY_MODE: 'mock',
      },
      reuseExistingServer: false,
      timeout: 30000,
    },
    {
      command: 'npx vite --port 5174 --host 127.0.0.1',
      url: 'http://127.0.0.1:5174',
      env: {
        VITE_API_BASE_URL: 'http://127.0.0.1:5001/api',
      },
      reuseExistingServer: false,
      timeout: 30000,
    },
  ],
});
