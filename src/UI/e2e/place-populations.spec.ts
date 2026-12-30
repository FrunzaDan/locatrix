import { audit } from './axe';
import { expect, published, test } from './fixtures';

// A place's Overview shows two populations (ADR-0127): each once among the key values, each saying whom it counts,
// with a line on why they differ. The tiles that repeated them are gone.

const county = () => published.entity('nuts3', 'Vaslui').id;

test('a county has each kind of population once among its key values, and says why they differ', async ({
  page,
}) => {
  await page.goto(`places/${county()}`);
  const cards = page.locator('lx-place-category-cards');
  const card = cards
    .locator('article.card')
    .filter({ has: page.locator('lx-population-who:not(:empty)') });
  await expect(card).toHaveCount(1);
  await expect(card.locator('lx-population-who:not(:empty)')).toHaveCount(2);
  await expect(card.getByText('living here', { exact: true })).toHaveCount(1);
  await expect(card.getByText('registered here', { exact: true })).toHaveCount(1);
  await expect(card.locator('p.who')).toBeVisible();
  await expect(page.locator('.facts lx-population-who')).toHaveText('registered here');
  await expect(page.getByTestId('place-overview').locator('lx-kpi-card')).toHaveCount(0);
  await audit(page, card);
});

// Births and older people are on every place's Demographics card (view `key-values`), whichever dataset has them there.
test('the Demographics card of a county has births and older people', async ({ page }) => {
  await page.goto(`places/${county()}`);
  const card = page
    .locator('lx-place-category-cards article.card')
    .filter({ has: page.locator('#place-overview-card-demographics') });
  const figures = card.locator('.metric-name');
  await expect(figures.filter({ hasText: /birth/i })).toHaveCount(1);
  await expect(figures.filter({ hasText: /65 and over/ })).toHaveCount(1);
  expect(await figures.count()).toBeLessThanOrEqual(4);
});
