import { defineConfig, devices } from '@playwright/test';

const deployedURL = process.env['E2E_FACE_NAV_BASE_URL'];

// This suite intercepts authenticated APIs and never writes attendance or user data.
export default defineConfig({
  testDir: '.',
  testMatch: 'face-navigation.spec.ts',
  workers: 1,
  retries: 0,
  // Public VPS runs include cold asset downloads over the test connection.
  timeout: deployedURL ? 120_000 : 45_000,
  expect: { timeout: deployedURL ? 60_000 : 15_000 },
  use: { baseURL: deployedURL ?? 'http://127.0.0.1:4201', trace: 'off', video: 'off', screenshot: 'off' },
  projects: [
    { name: 'mobile', use: { ...devices['Pixel 7'] } },
    { name: 'laptop', use: { ...devices['Desktop Chrome'] } },
  ],
  ...(deployedURL ? {} : { webServer: {
    command: 'npm run dev --workspace @absensi/web -- --port 4201',
    url: 'http://127.0.0.1:4201', reuseExistingServer: false, timeout: 120_000,
  } }),
});
