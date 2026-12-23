import { defineConfig, devices } from '@playwright/test';
import { API_URL, WEB_URL, WEB_PORT, apiEnv } from './test-env';

// Playwright e2e tests for Campus Events: a real browser, the real Vue app,
// the real NestJS API and a real PostgreSQL database (campus_events_e2e).
export default defineConfig({
  testDir: './tests',
  // Tests in one file run one after the other; files run in parallel (one worker each)
  fullyParallel: false,
  // A forgotten test.only fails the run on CI instead of silently skipping everything else
  forbidOnly: !!process.env.CI,
  // Retry only on CI. Locally a failure should stay a failure, so you look at it.
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 2 : undefined,
  reporter: [['list'], ['html', { open: 'never' }]],
  // Default timeouts: 30 s for a whole test, 5 s for each expect(...) to come true
  globalSetup: './global-setup.ts',

  use: {
    baseURL: WEB_URL, // so tests can write page.goto('/login')
    trace: 'on-first-retry', // a full recording of the test when it is retried
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
  },

  projects: [
    // 1. Logs in once per role and saves the browser state to playwright/.auth/
    { name: 'setup', testMatch: /.*\.setup\.ts/ },

    // 2. The tests. A file picks a saved login with test.use({ storageState: STATE.student })
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
      dependencies: ['setup'],
    },
    // Same tests in other engines: run `npx playwright install firefox webkit` first.
    // {
    //   name: 'firefox',
    //   use: { ...devices['Desktop Firefox'] },
    //   dependencies: ['setup'],
    // },
    // {
    //   name: 'mobile',
    //   use: { ...devices['Pixel 7'] },
    //   dependencies: ['setup'],
    // },
  ],

  // Playwright starts both servers before the tests and stops them after.
  // Locally it reuses servers that are already running (faster when you run tests often).
  webServer: [
    {
      name: 'API',
      // Create or update the tables first, then build and start NestJS
      command: 'npx prisma migrate deploy && npx nest start',
      cwd: '../api',
      env: apiEnv,
      url: `${API_URL}/events`,
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
      stdout: 'ignore',
    },
    {
      name: 'Web',
      command: `npx vite --port ${WEB_PORT} --strictPort`,
      cwd: '../web',
      env: { VITE_API_URL: API_URL },
      url: WEB_URL,
      reuseExistingServer: !process.env.CI,
    },
  ],
});
