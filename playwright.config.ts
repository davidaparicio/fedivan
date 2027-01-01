import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  reporter: 'list',
  use: {
    ...devices['Desktop Chrome'],
    launchOptions: {
      // Lets a machine use a Chromium it already has.
      executablePath: process.env.FEDIVAN_TEST_CHROMIUM || undefined,
      // Chromium connects ahead of time to sites it may visit, before the tests can answer for them.
      // Some versions also reload a page that failed, which can hide a test that reached for a real site.
      args: ['--disable-auto-reload', '--no-proxy-server', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1']
    }
  },
  // Each test starts its own server and fake network, see tests/e2e/fixtures.ts.
  projects: [
    { name: 'desktop', use: { viewport: { width: 1280, height: 800 } } },
    { name: 'phone', use: { viewport: { width: 360, height: 740 }, hasTouch: true } }
  ]
});
