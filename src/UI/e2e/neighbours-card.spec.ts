import type { Page } from '@playwright/test';
import { expect, param, published, test } from './fixtures';

// "Next to its neighbours" on a place's Overview (ADR-0121): the reader picks the figure there; the address keeps it, and
// the map, the distribution and the trend show the same one. Each neighbour opens the figure of both places over time.

const UNEMPLOYMENT = 'ro-registered-unemployment/unemployment_rate';
const card = (page: Page) => page.locator('lx-place-neighbour-bars');
const giurgiu = () => published.entity('nuts3', 'Giurgiu').id;

test('a figure picked in the card is in the address and on the map, and the page stays where it was', async ({
  page,
}) => {
  await page.goto(`places/${giurgiu()}`);
  await expect(card(page).locator('.bar-row').first()).toBeVisible({ timeout: 20_000 });
  const field = card(page).getByRole('combobox', { name: 'Figure to compare' });
  await field.scrollIntoViewIfNeeded();
  await field.click();
  await field.fill('registered unemployment rate');
  const before = await field.evaluate((el) => el.getBoundingClientRect().top);
  await page
    .getByRole('option', { name: /Registered unemployment rate/ })
    .first()
    .click();
  await expect.poll(() => param(page, 'figure')).toBe(UNEMPLOYMENT);
  await expect(card(page).locator('.lx-card-subtitle')).toContainText('unemployment rate');
  await expect(card(page).locator('.bar-row.me .bar-value')).toContainText('%');
  await expect(page.locator('lx-place-overview-map .what')).toContainText('unemployment rate');
  await expect(page.locator('.trend h2')).toContainText('unemployment rate');
  await expect
    .poll(async () =>
      Math.abs((await field.evaluate((el) => el.getBoundingClientRect().top)) - before),
    )
    .toBeLessThan(80);
});

test('a link with a figure opens on it; Compare shows both places on that figure', async ({
  page,
}) => {
  await page.goto(`places/${giurgiu()}?figure=${UNEMPLOYMENT}`);
  await expect(card(page).locator('.bar-row.me .bar-value')).toContainText('%', {
    timeout: 20_000,
  });
  await card(page).getByTestId('neighbour-compare').first().click();
  await expect(page).toHaveURL(/\/analytics\?tab=compare/);
  expect(param(page, 'indicator')).toBe(UNEMPLOYMENT);
  expect(param(page, 'places')?.split(',')).toHaveLength(2);
  expect(param(page, 'places')).toContain(giurgiu());
});
