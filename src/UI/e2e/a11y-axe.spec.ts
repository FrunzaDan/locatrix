import { expect, mapReady, published, test } from './fixtures';
import { audit } from './axe';

// Automated WCAG 2.2 A/AA checks (axe-core, dev-only, MPL-2.0; owner 2026-12-03) on every page, in the states a
// person reaches most: maps loaded, God's Eye with its table open, a dataset and the Analytics tabs. axe cannot judge
// what a map canvas draws; ADR-0024 covers the map's keyboard and table alternatives. Runs in English; the Romanian
// build is audited in i18n.spec.ts.

test('Dashboard', { tag: '@smoke' }, async ({ page }) => {
  await page.goto('./');
  await expect(page.locator('lx-kpi-card').first()).toBeVisible();
  await expect(page.locator('.rankings article').first()).toBeVisible();
  await audit(page);
});

test('Explore, by county and by municipality', async ({ page }) => {
  await page.goto('explore');
  await mapReady(page);
  await expect(page.locator('lx-geo-value-table tbody tr').first()).toBeVisible();
  await audit(page);
  await page.goto('explore?level=lau');
  await mapReady(page);
  await audit(page);
});

test("God's Eye, map and table view", { tag: '@smoke' }, async ({ page }) => {
  await page.goto('gods-eye');
  await mapReady(page);
  await audit(page);
  await page.goto('gods-eye?table=1');
  await mapReady(page);
  await expect(page.locator('#gods-eye-table-title')).toBeVisible();
  await audit(page);
  // Bivariate map: the table lists both indicators and what each colour means.
  await page.goto(
    'gods-eye?layer=ro-gdp-nuts3/gdp_per_inhabitant&compare=ro-population-nuts3/population&table=1',
  );
  await mapReady(page);
  await expect(page.locator('lx-geo-value-table th', { hasText: 'Map colour' })).toBeVisible();
  await audit(page);
});

test('Datasets list and a dataset', { tag: '@smoke' }, async ({ page }) => {
  await page.goto('datasets');
  await expect(page.locator('a[href*="/datasets/"]').first()).toBeVisible();
  await audit(page);
  const id = published.catalog().datasets[0].id;
  await page.goto(`datasets/${id}`);
  await expect(page.locator('h1')).toBeVisible();
  await audit(page);
});

test('Analytics, compare and correlation', async ({ page }) => {
  await page.goto('analytics');
  await expect(page.locator('lx-compare-panel')).toBeVisible();
  // The featured comparison's rows, which rise in after their data: audited once they are there.
  await expect(page.locator('lx-compare-panel tbody tr').first()).toBeVisible();
  await audit(page);
  await page.goto('analytics?places=');
  await expect(page.locator('lx-compare-panel')).toBeVisible();
  await audit(page);
  await page.goto('analytics?tab=correlation');
  await expect(page.locator('lx-correlation-panel')).toBeVisible();
  // Settled: the pickers have their values (their labels float with a transition once data loads) and the reading shows.
  await expect(page.locator('lx-correlation-panel lx-correlation-stat').first()).toBeVisible();
  await audit(page);
});

test('Data operations', async ({ page }) => {
  await page.goto('admin');
  await expect(page.locator('h1')).toBeVisible();
  await audit(page);
});
