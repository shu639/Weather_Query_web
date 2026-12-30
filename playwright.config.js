import { defineConfig } from '@playwright/test';

const baseURL = 'http://127.0.0.1:3961';
export default defineConfig({
  timeout: 60_000,
  testDir: './tests',
  testMatch: '**/*.spec.js',
  use: {
    baseURL,
    locale: 'zh-CN',
    timezoneId: 'America/Los_Angeles',
    viewport: { width: 1440, height: 1000 },
    launchOptions: { executablePath: process.env.CHROMIUM_PATH || undefined },
  },
  webServer: {
    command: 'python3 -m http.server 3961 --bind 127.0.0.1 --directory day1_weather',
    url: baseURL,
    stderr: 'ignore',
  },
});
