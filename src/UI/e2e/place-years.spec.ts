import type { Page } from '@playwright/test';
import { audit } from './axe';
import { expect, param, published, test } from './fixtures';

// "Your years here" (ADR-0138): the reader's year of birth on a place's Overview, the facts it gives and the whole views they
// lead to. The figures themselves are checked by the specs of those views.

const card = (page: Page) => page.getByTestId('place-years');

test('a typed year shows its facts, stays in the address, and leads to the whole views', async ({
  page,
}) => {
  await page.goto(`places/${published.entity('lau', 'Municipiul Sighișoara').id}`);
  const field = card(page).getByLabel('Year of birth');
  await expect(field).toBeVisible({ timeout: 20_000 });
  await expect(card(page).getByTestId('place-years-facts')).toHaveCount(0);

  await field.fill('1850');
  await field.press('Enter');
  await expect(card(page)).toContainText('Write a year from');
  await field.fill('1990');
  await expect.poll(() => param(page, 'years')).toBe('1990');
  await expect(card(page)).toContainText('Born in 1986–1990');
  await expect(card(page)).toContainText('When you were 5 to 15 (1995–2005)');

  await card(page).getByRole('link', { name: 'The climate of your childhood' }).click();
  await expect(page.getByTestId('place-childhood-born')).toHaveValue('1990');
  await expect(page.locator('#place-childhood')).toBeInViewport({ timeout: 20_000 });
  await page.goBack();
  await card(page).getByRole('link', { name: 'Your generation here' }).click();
  await expect(page.getByTestId('place-generations-born')).toHaveValue('1986-1990');
});

test('has its facts for a county and the country too', async ({ page }) => {
  const country = published.entities().find((e) => e.level === 'country')!.id;
  for (const id of [published.entity('nuts3', 'Giurgiu').id, country]) {
    await page.goto(`places/${id}?years=1975`);
    await expect(card(page).locator('[data-fact]')).toHaveCount(4, { timeout: 20_000 });
  }
});

test('reads in Romanian on a 360 px phone without scrolling sideways; axe passes', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto(`/ro/places/${published.entity('lau', 'Biertan').id}?years=1990`);
  await expect(card(page)).toContainText('Născuți în 1986–1990', { timeout: 20_000 });
  await expect(card(page)).toContainText('anul în care ați împlinit 14 ani');
  await expect(card(page)).toContainText('anul în care ați împlinit 30 de ani');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  const field = card(page).getByTestId('place-years-born');
  expect((await field.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await audit(page, card(page));
});
