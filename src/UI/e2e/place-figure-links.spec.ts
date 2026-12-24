import type { Locator } from '@playwright/test';
import { expect, openPlaceTab, param, published, test } from './fixtures';

// A link to a place carries the figure it stands beside (ADR-0118): the place page opens that figure's row in its tab.
// Connected data and the details of a value keep the place the other way round.

const UNEMPLOYMENT = 'ro-registered-unemployment/unemployment_rate';
const GDP = 'ro-gdp-nuts3/gdp_per_inhabitant';

const row = (key: string) => `[id="value-${key}"]`;

test('a county in a ranking of the dashboard opens at the figure it was ranked by', async ({
  page,
}) => {
  await page.goto('dashboard');
  const link = page.locator(`main a[href*="#value-${UNEMPLOYMENT}"]`).first();
  await link.click();
  await expect(page).toHaveURL(new RegExp(`/places/[^?#]+\\?tab=labour#value-${UNEMPLOYMENT}$`));
  const target = page.locator(row(UNEMPLOYMENT));
  await expect(target).toBeInViewport();
  await expect(target).toBeFocused();
  await expect(target).toContainText('Registered unemployment rate');
});

test('a commune opens its county’s figure; a figure it has not leaves it on the overview', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const commune = published.entities().find((e) => e.level === 'lau')!;
  await page.goto(`places/${commune.id}#value-${GDP}`);
  await expect(page.locator(row(GDP))).toBeInViewport({ timeout: 20_000 });
  expect(param(page, 'tab')).toBe('economy');
  // A figure without a row of its own opens its dataset's table; one of no dataset here opens nothing.
  await page.goto(`places/${commune.id}#value-${GDP}-not-published`);
  await expect(page.locator('[id="place-ds-ro-gdp-nuts3"]')).toBeInViewport({ timeout: 20_000 });
  expect(param(page, 'tab')).toBe('economy');
  await page.goto(`places/${commune.id}#value-not-published/figure`);
  await expect(page.getByTestId('place-tabs')).toBeVisible();
  await expect(page.locator('lx-place-overview')).toBeVisible();
  expect(param(page, 'tab')).toBeNull();
});

test('the "bottom 10%" tile opens the worst list, and Back returns to the tile', async ({
  page,
}) => {
  await page.goto(`places/${published.entity('nuts3', 'Giurgiu').id}`);
  const tile = page.locator('lx-place-stat-strip a[href$="#place-stand-out-bottom"]');
  const top = (target: Locator) => target.evaluate((el) => el.getBoundingClientRect().top);
  await tile.scrollIntoViewIfNeeded();
  await page.waitForTimeout(500);
  const before = await top(tile);
  await tile.click();
  await expect(page.locator('#place-stand-out-bottom')).toBeInViewport();
  expect(param(page, 'tab')).toBe('stand-out');
  await page.goBack();
  await expect(tile).toBeInViewport();
  await expect.poll(async () => Math.abs((await top(tile)) - before)).toBeLessThan(40);
});

test('the details of a value lead to the maps and keep the place in the connected data', async ({
  page,
}) => {
  const { id } = published.entity('nuts3', 'Giurgiu');
  await page.goto(`places/${id}`);
  const panel = await openPlaceTab(page, 'economy');
  await panel.locator(row(GDP)).getByTestId('value-details').click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByTestId('value-details-gods-eye')).toHaveAttribute(
    'href',
    new RegExp(`/gods-eye\\?.*place=${id}`),
  );
  const patterns = dialog.locator('a[href*="cplace="]');
  await expect(patterns.first()).toHaveAttribute('href', new RegExp(`cplace=${id}`));
  await dialog.getByTestId('value-details-map').click();
  await expect(page).toHaveURL(new RegExp(`/explore\\?.*place=${id}`));
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('a correlation opened for a place picks it out', async ({ page }) => {
  const { id } = published.entity('nuts3', 'Giurgiu');
  await page.goto(`analytics?tab=correlation&x=${GDP}&y=${UNEMPLOYMENT}&level=nuts3&cplace=${id}`);
  const section = page.getByRole('region', { name: 'Pick out places' });
  await expect(section.locator('p.status')).toHaveText(/^1 of \d+ counties picked out\.$/);
  await expect(section.locator('.names').getByRole('link', { name: 'Giurgiu' })).toBeVisible();
  await section.getByRole('button', { name: 'Clear' }).click();
  await expect.poll(() => param(page, 'cplace')).toBeNull();
});
