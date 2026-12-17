import { defineConfig } from '@playwright/test';

const host = '127.0.0.1';
const port = 5184;
const baseURL = `http://${host}:${port}`;

export default defineConfig({
  testDir: './tests/browser',
  testMatch: '**/*.browser.ts',
  use: {
    baseURL,
    locale: 'en-GB',
  },
  webServer: {
    command: `npm run dev -- --host ${host} --port ${port} --strictPort`,
    url: baseURL,
  },
});
