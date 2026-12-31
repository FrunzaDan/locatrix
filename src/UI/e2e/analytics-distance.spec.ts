import type { Page } from '@playwright/test';
import { audit } from './axe';
import { expect, param, published, test } from './fixtures';

// The Analytics "Distance" tab (ADR-0146): opens on the first example, the bands count the communes of the published
// distances, the controls write the link. Expected counts come from the published data, never from literals.

const DISTANCE = 'ro-large-city-distance';
const KM = 'large_city_distance_km';
const CITY = 'nearest_large_city';
/** The upper ends of the bands, in km. */
const ENDS = [10, 15, 20, 25, 30, 40, 60, Infinity];

/** How many places each band has, of all cities or of one. */
function bands(towns: boolean, city?: number): string[] {
  const rows = published.rows(DISTANCE);
  const urban = new Set(
    (published.entities() as { id: string; urban?: boolean }[])
      .filter((e) => e.urban)
      .map((e) => e.id),
  );
  const nearest = new Map(rows.filter((r) => r[0] === CITY).map((r) => [r[1], r[3]] as const));
  const counts = ENDS.map(() => 0);
  for (const [indicator, id, , km] of rows) {
    if (
      indicator === KM &&
      km > 0 &&
      (towns || !urban.has(id)) &&
      (city === undefined || nearest.get(id) === city)
    ) {
      counts[ENDS.findIndex((end) => km < end)]++;
    }
  }
  return counts.map((n) => n.toLocaleString('en-GB'));
}

const panelOf = (page: Page) => page.locator('lx-distance-panel');
const places = (page: Page) => panelOf(page).locator('tbody tr td:nth-child(2)');

/** Chooses an option of one of the panel's selects with the keyboard alone. */
async function choose(page: Page, select: string, option: string): Promise<void> {
  await panelOf(page).getByTestId(select).focus();
  await page.keyboard.press('Enter');
  const wanted = page.getByRole('option', { name: option, exact: true });
  await expect(wanted).toBeVisible();
  // The first letters: a keyboard of the test has no ș. Enter counts only once the select has found them.
  await page.keyboard.type(option.slice(0, 3));
  await expect(wanted).toHaveClass(/mat-mdc-option-active/);
  await page.keyboard.press('Enter');
  await expect(wanted).toHaveCount(0);
}

test('opens on the first example, with the communes of each band and a map', async ({ page }) => {
  await page.goto('analytics?tab=distance');
  const panel = panelOf(page);
  const first = panel.locator('a.example').first();
  await expect(first).toHaveAttribute('aria-current', 'true');
  await expect.poll(() => param(page, 'diind')).not.toBeNull();
  expect(param(page, 'tab')).toBe('distance');
  await expect(panel.locator('lx-distance-chart canvas').first()).toBeVisible();
  await expect(places(page)).toHaveText(bands(false));
  // The words of the country's view: what makes a city large, and the rings of medium cities under the chart.
  await expect(panel.locator('.intro')).toContainText('150,000');
  await expect(panel.locator('.medium')).not.toBeEmpty();
  await expect(panel.locator('lx-source-attribution')).toContainText(
    published.attribution(published.dataset(DISTANCE).sourceIds[0]),
  );
  await panel.getByRole('heading', { name: 'Where the bands are' }).scrollIntoViewIfNeeded();
  await expect(panel.locator('lx-distance-map canvas.maplibregl-canvas')).toBeVisible();
  await audit(page, panel);
});

test('one city, the towns and an earlier year, by keyboard, all in the link', async ({ page }) => {
  await page.goto('analytics?tab=distance');
  const panel = panelOf(page);
  await expect(places(page).first()).toBeVisible();
  const categories = published.dataset(DISTANCE).indicators.find((i) => i.id === CITY)!
    .categories as { code: number; label: string }[];
  const city = categories[0];
  await choose(page, 'distance-city', city.label);
  await expect.poll(() => param(page, 'dicity')).toBe(String(city.code));
  await expect(places(page)).toHaveText(bands(false, city.code));
  const towns = panel.getByRole('checkbox', { name: 'Show the towns too' });
  await towns.focus();
  await page.keyboard.press('Space');
  await expect.poll(() => param(page, 'ditowns')).toBe('1');
  await expect(places(page)).toHaveText(bands(true, city.code));
  // No longer the example as written: a way back.
  await panel.getByRole('link', { name: 'Back to the example' }).click();
  await expect.poll(() => param(page, 'dicity')).toBeNull();
  await expect(places(page)).toHaveText(bands(false));
  await choose(page, 'distance-from', 'Not shown');
  await expect.poll(() => param(page, 'difrom')).toBeNull();
  await expect.poll(() => param(page, 'dishow')).toBeNull();
  await expect(panel.getByRole('radio', { name: '% change' })).toBeDisabled();
  await expect(page.locator('lx-link-notice .link-notice')).toHaveCount(0);
});

test('on a phone nothing but the table scrolls sideways, in both themes', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('analytics?tab=distance');
  const panel = panelOf(page);
  await expect(places(page).first()).toBeVisible();
  await panel.getByRole('heading', { name: 'Where the bands are' }).scrollIntoViewIfNeeded();
  await expect(panel.locator('lx-distance-map canvas.maplibregl-canvas')).toBeVisible();
  const [wide, view] = await page.evaluate(() => [
    document.documentElement.scrollWidth,
    document.documentElement.clientWidth,
  ]);
  expect(wide).toBeLessThanOrEqual(view);
  await audit(page, panel);
});

test('a link with parts that do not exist says so', async ({ page }) => {
  await page.goto('analytics?tab=distance&diind=nope/x&dicity=999');
  await expect(places(page)).toHaveText(bands(false));
  const notice = page.locator('lx-link-notice');
  await expect(notice).toContainText('nope/x');
  await expect(notice).toContainText('999');
});
