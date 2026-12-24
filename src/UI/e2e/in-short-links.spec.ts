import { expect, published, test } from './fixtures';

// Each sentence of "In short" leads to what it sums up: a figure's row or a written view, on its tab. Back returns to it.

const places = () => [
  published.entity('lau', 'Biertan').id,
  published.entity('nuts3', 'Giurgiu').id,
  published.entities().find((e) => e.level === 'country')!.id,
];

for (const [index, name] of ['a commune', 'a county', 'the country'].entries()) {
  test(`every sentence about ${name} leads to a part of the page that is there`, async ({
    page,
  }) => {
    test.slow(); // a page load for each sentence
    const id = places()[index];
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
}

test('a sentence opens its figure, and Back returns to the sentence', async ({ page }) => {
  await page.goto(`places/${places()[0]}`);
  const links = page.getByTestId('place-in-short').getByTestId('in-short-lead');
  const births = links.filter({ hasText: 'Births' });
  await births.scrollIntoViewIfNeeded({ timeout: 20_000 });
  await births.click();
  await expect(page.locator('[id="value-ro-vital-events-uat/live_births"]')).toBeInViewport({
    timeout: 20_000,
  });
  await page.goBack();
  await expect(births).toBeInViewport();
});
