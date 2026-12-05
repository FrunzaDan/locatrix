import { defineConfig, devices } from '@playwright/test';

const PORT = Number(process.env['E2E_PORT'] ?? 4400);
/** E2E_BASE_URL (e.g. https://example.org/) runs the suite against that host instead of the local server. */
const REMOTE = process.env['E2E_BASE_URL']?.replace(/\/*$/, '/');
/**
 * Specs that assert on response times (ms after a click or key). They run in their own project, one at a time:
 * `./build-test.sh` runs them after the rest, so the other workers' load does not decide the result.
 */
const TIMING = /(gods-eye-response|indicator-picker|analytics-gallery)\.spec\.ts$/;
const DESKTOP = { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } };

/**
 * End-to-end suite: runs against the production build (`npm run build`) and the data it ships with, in Chromium
 * with real WebGL through SwiftShader (no GPU needed). External requests (the OpenFreeMap basemap) are blocked
 * unless E2E_NETWORK=1, so the suite is deterministic and also covers the boundaries-only fallback.
 * The build has one folder per language (ADR-0026): tests open pages relative to the English one (`baseURL` ends in
 * /en/, so `page.goto('explore?…')`); i18n.spec.ts opens /ro/ and the root page itself.
 * With E2E_BASE_URL set, no local server starts and the suite runs against that host (Documentation/Hosting.md).
 */
export default defineConfig({
  testDir: '.',
  outputDir: '../test-results/e2e',
  fullyParallel: true,
  forbidOnly: !!process.env['CI'],
  retries: process.env['CI'] ? 1 : 0,
  timeout: 60_000,
  // Measured 2026-12-04 on 8 cores, 100 tests: 1 worker 243 s, 2 workers 158-188 s, 3 workers 190 s, 4 workers 149-157 s, all
  // green on every run. Pinned so it does not change with the core count.
  workers: 4,
  expect: { timeout: 15_000 },
  reporter: [
    ['list'],
    ['html', { outputFolder: process.env['E2E_REPORT'] ?? '../playwright-report', open: 'never' }],
  ],
  use: {
    baseURL: `${REMOTE ?? `http://localhost:${PORT}/`}en/`,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    launchOptions: {
      args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
    },
  },
  projects: [
    { name: 'desktop', testIgnore: TIMING, use: DESKTOP },
    {
      name: 'timing',
      testMatch: TIMING,
      workers: 1,
      outputDir: '../test-results/e2e-timing',
      use: DESKTOP,
    },
  ],
  webServer: REMOTE
    ? undefined
    : {
        command: `node e2e/static-server.mjs dist/locatrix-web/browser ${PORT}`,
        cwd: '..',
        url: `http://localhost:${PORT}/index.html`,
        reuseExistingServer: !process.env['CI'],
        timeout: 20_000,
      },
});
