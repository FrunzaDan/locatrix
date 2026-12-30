import { expect, published, test } from './fixtures';

// Each sentence of "In short" leads to what it sums up: a figure's row or a written view, on its tab.

test('every sentence about a commune leads to a part of the page that is there', async ({
  page,
}) => {
  test.slow(); // a page load for each sentence
  const id = published.entity('lau', 'Biertan').id;
  const card = page.getByTestId('place-in-short');
  await page.goto(`places/${id}`);
  await expect(card).toBeVisible({ timeout: 20_000 });
  const sentences = await card.locator('li').count();
  const withLinks = await card.locator('li', { has: page.getByTestId('in-short-lead') }).count();
  expect(withLinks).toBe(sentences);
  const links = await card
    .getByTestId('in-short-lead')
    .evaluateAll((all) => all.map((a) => a.getAttribute('href')!));
  expect(new Set(links).size).toBe(links.length);
  for (const href of links) {
    await page.goto(href);
    const target = decodeURIComponent(href.split('#')[1]);
    await expect(page.locator(`[id="${target}"]`), href).toBeInViewport({ timeout: 20_000 });
  }
});
