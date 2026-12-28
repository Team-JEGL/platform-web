import { defineConfig, devices } from '@playwright/test';

const origin = 'http://127.0.0.1:19480';

/** Runs dist/ behind the deploy nginx template. Build first; needs Docker. */
export default defineConfig({
  testDir: '.',
  outputDir: '../test-results/nginx',
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  reporter: 'list',
  use: { baseURL: origin, locale: 'ko-KR' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: 'node e2e-nginx/stack.mjs',
    cwd: '..',
    url: `${origin}/api/v1/session`,
    timeout: 60_000,
    gracefulShutdown: { signal: 'SIGTERM', timeout: 15_000 },
  },
});
