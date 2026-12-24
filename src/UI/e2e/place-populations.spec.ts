import { audit } from './axe';
import { expect, published, test } from './fixtures';

// A place's Overview shows two populations (ADR-0127): each once among the key values, each saying whom it counts,
// with a line on why they differ. The tiles that repeated them are gone; their old address leads to the key values.

const county = () => published.entity('nuts3', 'Vaslui').id;
const country = () => published.entities().find((e) => e.level === 'country')!.id;

for (const [name, id] of [
  ['county', county],
  ['country', country],
] as const) {
  test(`a ${name} has each kind of population once among its key values, and says why they differ`, async ({
    page,
  }) => {
    await page.goto(`places/${id()}`);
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
}

// Births and older people are on every place's Demographics card (view `key-values`), whichever dataset has them there.
for (const [level, name] of [
  ['country', ''],
  ['nuts2', ''],
  ['nuts3', 'Vaslui'],
  ['lau', 'Fundata'],
] as const) {
  test(`the Demographics card has births and older people at the level ${level}`, async ({
    page,
  }) => {
    const id = name
      ? published.entity(level, name).id
      : published.entities().find((e) => e.level === level)!.id;
    await page.goto(`places/${id}`);
    const card = page
      .locator('lx-place-category-cards article.card')
      .filter({ has: page.locator('#place-overview-card-demographics') });
    const figures = card.locator('.metric-name');
    await expect(figures.filter({ hasText: /birth/i })).toHaveCount(1);
    await expect(figures.filter({ hasText: /65 and over/ })).toHaveCount(1);
    expect(await figures.count()).toBeLessThanOrEqual(4);
  });
}

test('side by side shows births and older people of both counties, once each', async ({ page }) => {
  await page.goto(`places/${county()}?tab=versus&vs=${published.entity('nuts3', 'Giurgiu').id}`);
  const demographics = page
    .locator('lx-place-versus section.category')
    .filter({ has: page.locator('#place-versus-cat-demographics') });
  for (const name of [/birth/i, /65 and over/]) {
    const pair = demographics.locator('li.pair').filter({ hasText: name });
    await expect(pair).toHaveCount(1);
    await expect(pair.locator('.side .value')).toHaveCount(2);
  }
  await expect(demographics.getByText('living here', { exact: true })).toHaveCount(2);
  await expect(demographics.getByText('registered here', { exact: true })).toHaveCount(2);
  await audit(page, demographics);
});

test('the old address of the headline tiles leads to the key values', async ({ page }) => {
  await page.goto(`places/${county()}#place-headlines`);
  await expect(page).toHaveURL(/#place-overview-categories$/);
  await expect(page.locator('#place-overview-categories')).toBeInViewport({ timeout: 20_000 });
});
