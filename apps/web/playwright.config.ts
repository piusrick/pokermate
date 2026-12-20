import { defineConfig, devices } from '@playwright/test';

// End-to-end tests run against a production build (`--mode e2e` adds timing hooks, see src/e2eHooks.ts).
// CI runs Chromium and WebKit (Safari's engine). Set PW_CHROMIUM_PATH to use an already-installed Chromium.
const chromiumPath = process.env.PW_CHROMIUM_PATH;

export default defineConfig({
  testDir: './e2e',
  timeout: 120_000,
  fullyParallel: false,
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  reporter: process.env.CI ? [['list'], ['github']] : 'list',
  use: { baseURL: 'http://localhost:4173', trace: process.env.CI ? 'retain-on-failure' : 'off' },
  webServer: {
    command: 'pnpm exec vite build --mode e2e && pnpm exec vite preview --port 4173 --strictPort',
    url: 'http://localhost:4173',
    reuseExistingServer: false,
    timeout: 120_000,
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        ...(chromiumPath ? { launchOptions: { executablePath: chromiumPath } } : {}),
      },
    },
    ...(process.env.E2E_CHROMIUM_ONLY
      ? []
      : [{ name: 'webkit', use: { ...devices['Desktop Safari'] } }]),
  ],
});
