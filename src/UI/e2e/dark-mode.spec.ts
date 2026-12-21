import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { expect, mapReady, openPlaceTab, published, showEveryPlaceTab, test } from './fixtures';
import { audit } from './axe';

// Dark mode (D12; owner, plan 04g question 3): the app follows the system's colour scheme, a System / Light / Dark
// switch in the shell overrides it and is remembered, printing is always light, and `/embed/map` takes `theme=`.
// Every page passes axe (WCAG 2.2 AA, colour contrast included) in dark, as a11y-axe.spec.ts checks light.

const DATA_DIR = join(__dirname, '..', 'dist', 'locatrix-web', 'browser', 'data');
const SCHOOLS = 'dataset=ro-school-network&indicator=education_units';
/** The dark page background (`--lx-bg`, styles.scss) and the light one, as computed colours. */
const DARK_BG = 'rgb(17, 17, 17)';
const LIGHT_BG = 'rgb(248, 250, 252)';

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
});

/** The theme drawn on <html> and the page's computed background. */
async function theme(page: Page): Promise<{ attribute: string | null; background: string }> {
  return page.evaluate(() => ({
    attribute: document.documentElement.getAttribute('data-theme'),
    background: getComputedStyle(document.body).backgroundColor,
  }));
}

test('follows a dark system: Dashboard, Datasets, a dataset, About and Data operations pass axe', async ({
  page,
}) => {
  await page.goto('./');
  await expect(page.locator('lx-kpi-card').first()).toBeVisible();
  await expect(page.locator('.rankings article').first()).toBeVisible();
  expect(await theme(page)).toEqual({ attribute: 'dark', background: DARK_BG });
  await audit(page);

  await page.goto('datasets');
  await expect(page.locator('a[href*="/datasets/"]').first()).toBeVisible();
  await audit(page);
  await page.goto(`datasets/${published.catalog().datasets[0].id}`);
  await expect(page.locator('h1')).toBeVisible();
  await audit(page);

  await page.goto('about');
  await expect(page.locator('h1')).toBeVisible();
  await audit(page);

  await page.goto('admin');
  await expect(page.locator('h1')).toBeVisible();
  await audit(page);
});

test('Explore and God’s Eye pass axe in dark, maps included', async ({ page }) => {
  await page.goto('explore');
  await mapReady(page);
  await expect(page.locator('lx-geo-value-table tbody tr').first()).toBeVisible();
  await audit(page);

  await page.goto('gods-eye');
  await mapReady(page);
  await audit(page);
  await page.goto('gods-eye?table=1');
  await mapReady(page);
  await expect(page.locator('#gods-eye-table-title')).toBeVisible();
  await audit(page);
});

test('the bivariate map passes axe in dark and its "both high" legend cell is the lifted dark green', async ({
  page,
}) => {
  await page.goto(
    'gods-eye?layer=ro-gdp-nuts3/gdp_per_inhabitant&compare=ro-population-nuts3/population',
  );
  await mapReady(page);
  // Top row first: the third cell is both high (#3c7547, 3.2:1 on #191919; the light theme's is #0c4a1f).
  const cell = page.locator('lx-bivariate-legend .cell').nth(2);
  await expect(cell).toHaveCSS('background-color', 'rgb(60, 117, 71)');
  await audit(page);
});

test('Analytics passes axe in dark, compare and correlation', async ({ page }) => {
  await page.goto('analytics');
  await expect(page.locator('lx-compare-panel')).toBeVisible();
  await audit(page);
  await page.goto('analytics?tab=correlation');
  await expect(page.locator('lx-correlation-panel')).toBeVisible();
  // Settled: the pickers have their values (their labels float with a transition once data loads) and the reading shows.
  await expect(page.locator('lx-correlation-panel lx-correlation-stat').first()).toBeVisible();
  await audit(page);
});

/** Whether a published two-source check lists the place (its page then shows "Two sources"). */
function listedByACheck(id: string): boolean {
  const file = join(DATA_DIR, 'checks.json');
  if (!existsSync(file)) {
    return false;
  }
  const { findings } = JSON.parse(readFileSync(file, 'utf8')) as {
    findings: { tests: { places: { geoId: string }[] }[] }[];
  };
  return findings.some((f) => f.tests.some((t) => t.places.some((p) => p.geoId === id)));
}

test('a place page passes axe in dark and prints light', async ({ page }) => {
  test.slow(); // every tab's parts in one axe run over a ~47k-element page: over 60 s under load (2026-12-09)
  test.skip(
    !existsSync(join(DATA_DIR, 'places')),
    'The built data has no place files (ADR-0037): the place page needs them.',
  );
  const county = published.entity('nuts3', 'Cluj');
  await page.goto(`places/${county.id}`);
  await expect(page.getByTestId('place-overview')).toBeVisible();
  expect(await theme(page)).toEqual({ attribute: 'dark', background: DARK_BG });
  // Two sources: checks.json loads when the Data tab opens; wait for the section when a check lists the county.
  const checks = page.waitForResponse((r) => r.url().endsWith('/data/checks.json'));
  await openPlaceTab(page, 'data');
  await checks;
  if (listedByACheck(county.id)) {
    await expect(page.locator('section[aria-labelledby="place-two-sources"]')).toBeVisible();
  }
  // Every kind of part once, every tab's panel shown at once (axe skips hidden panels; one run per tab walks the
  // ~47k-element page each time): axe over the whole page passed 60 s under load. The other category tabs repeat the
  // first one's components; the whole page in light: place-page.spec.ts.
  const hide = await showEveryPlaceTab(page);
  const section = (heading: string) => page.locator(`section[aria-labelledby="${heading}"]`);
  await audit(
    page,
    page.locator('lx-page-header'),
    page.getByTestId('place-hero-facts'),
    page.locator('lx-place-breadcrumbs'),
    page.locator('lx-tab-bar:has([data-testid="place-tabs"])'),
    page.locator('lx-place-overview'),
    section('place-stand-out'),
    page.locator('section.lx-card.category').first(),
    section('place-two-sources'),
    page.locator('lx-place-representation'),
    page.locator('lx-place-twins'),
    section('place-neighbours'),
    page.locator('lx-place-nearby'),
    section('place-children'),
    section('place-gaps'),
    section('place-sources'),
    section('place-downloads'),
  );
  await hide();

  await page.emulateMedia({ media: 'print', colorScheme: 'dark' });
  await expect.poll(() => theme(page)).toEqual({ attribute: 'light', background: LIGHT_BG });
  const card = await page.evaluate(
    () => getComputedStyle(document.querySelector('.lx-card') ?? document.body).backgroundColor,
  );
  expect(card).not.toBe('rgb(25, 25, 25)');

  await page.emulateMedia({ media: 'screen', colorScheme: 'dark' });
  await expect.poll(() => theme(page)).toEqual({ attribute: 'dark', background: DARK_BG });
});

test('the switch picks Light over a dark system, remembers it across a reload, and back to System', async ({
  page,
}) => {
  await page.goto('datasets');
  const group = page.getByRole('group', { name: 'Colour theme' });
  const system = group.getByRole('button', { name: 'Theme as on this device' });
  const light = group.getByRole('button', { name: 'Light theme' });
  await expect(system).toHaveAttribute('aria-pressed', 'true');
  expect((await theme(page)).attribute).toBe('dark');

  // Keyboard: Tab reaches the switch, Enter presses a button.
  await light.focus();
  await page.keyboard.press('Enter');
  await expect(light).toHaveAttribute('aria-pressed', 'true');
  await expect(system).toHaveAttribute('aria-pressed', 'false');
  await expect.poll(() => theme(page)).toEqual({ attribute: 'light', background: LIGHT_BG });
  await audit(page);

  await page.reload();
  await expect(group.getByRole('button', { name: 'Light theme' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  // Set before the first paint by index.html, then kept by the app.
  expect(await theme(page)).toEqual({ attribute: 'light', background: LIGHT_BG });

  await system.click();
  await expect.poll(() => theme(page)).toEqual({ attribute: 'dark', background: DARK_BG });
  expect(await page.evaluate(() => localStorage.getItem('lx-theme'))).toBe('system');
});

test('a stored Dark is drawn from the first paint, with no light flash', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.addInitScript(() => localStorage.setItem('lx-theme', 'dark'));
  // The attribute as the document is parsed, before the app's scripts run.
  await page.addInitScript(() => {
    document.addEventListener('DOMContentLoaded', () => {
      (window as unknown as { lxFirstTheme: string | null }).lxFirstTheme =
        document.documentElement.getAttribute('data-theme');
    });
  });
  await page.goto('datasets');
  await expect(page.locator('a[href*="/datasets/"]').first()).toBeVisible();
  expect(
    await page.evaluate(() => (window as unknown as { lxFirstTheme: string }).lxFirstTheme),
  ).toBe('dark');
  expect(await theme(page)).toEqual({ attribute: 'dark', background: DARK_BG });
});

test('/embed/map follows the system, takes theme=, passes axe in dark and stores nothing', async ({
  page,
}) => {
  await page.goto(`embed/map?${SCHOOLS}&level=nuts3`);
  await mapReady(page);
  expect((await theme(page)).attribute).toBe('dark');
  await audit(page);

  await page.goto(`embed/map?${SCHOOLS}&level=nuts3&theme=light`);
  await mapReady(page);
  expect((await theme(page)).attribute).toBe('light');
  await audit(page);

  // A reader who chose Light on Clar still gets the system's theme in an embed without theme=.
  await page.evaluate(() => localStorage.setItem('lx-theme', 'light'));
  await page.goto(`embed/map?${SCHOOLS}&level=nuts3`);
  await mapReady(page);
  expect((await theme(page)).attribute).toBe('dark');
  expect(await page.evaluate(() => localStorage.getItem('lx-theme'))).toBe('light');
});
