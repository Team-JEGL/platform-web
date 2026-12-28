import { defineConfig, devices } from '@playwright/test';

const origin = 'https://127.0.0.1:19443';

/** Runs dist/ against the real web-bff. Build first, then set BFF_JAR; see README. */
export default defineConfig({
  testDir: '.',
  outputDir: '../test-results/bff',
  workers: 1,
  reporter: 'list',
  use: { baseURL: origin, ignoreHTTPSErrors: true, locale: 'ko-KR' },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } },
    },
  ],
  webServer: {
    command: 'node e2e-bff/stack.mjs',
    cwd: '..',
    url: `${origin}/api/v1/session`,
    ignoreHTTPSErrors: true,
    timeout: 60_000,
    gracefulShutdown: { signal: 'SIGTERM', timeout: 15_000 },
  },
});
