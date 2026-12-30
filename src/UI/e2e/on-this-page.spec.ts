import type { Page } from '@playwright/test';
import { audit } from './axe';
import { expect, published, test } from './fixtures';

// "On this page" (ADR-0119): a floating button on long pages opens the list of the sections shown; each is a link to
// its own address, which can be copied; Back returns to where the reader was.

const button = (page: Page) => page.getByTestId('on-this-page');
const list = (page: Page) => page.getByRole('navigation', { name: 'On this page' });
const giurgiu = () => published.entity('nuts3', 'Giurgiu').id;

test('the list of a place’s Overview leads to a section, marks it, and Back returns', async ({
  page,
}) => {
  await page.goto(`places/${giurgiu()}`);
  await button(page).click();
  await expect(list(page).getByRole('link', { name: 'At a glance' })).toBeVisible();
  await audit(page, list(page));
  await list(page).getByRole('link', { name: 'Where it ranks' }).click();
  await expect(page).toHaveURL(/#place-overview-ranks$/);
  await expect(list(page)).toHaveCount(0);
  const heading = page.locator('#place-overview-ranks');
  await expect(heading).toBeInViewport();
  await expect(heading).toBeFocused();
  await expect(async () => {
    await button(page).click();
    await expect(list(page).locator('[aria-current="location"]')).toHaveText('Where it ranks', {
      timeout: 1000,
    });
  }).toPass();
  await page.keyboard.press('Escape');
  await expect(button(page)).toBeFocused();
  await page.goBack();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeLessThan(5);
});

for (const path of ['dashboard', 'about', 'categories/economy', 'datasets/ro-gdp-nuts3']) {
  test(`${path} lists sections that are all on the page`, async ({ page }) => {
    await page.goto(path);
    await button(page).click();
    const links = list(page).getByRole('link');
    await expect(links.first()).toBeVisible();
    expect(await links.count()).toBeGreaterThanOrEqual(3);
    const ids = await links.evaluateAll((all) =>
      all.map((a) => decodeURIComponent((a as HTMLAnchorElement).hash.slice(1))),
    );
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) {
      await expect(page.locator(`[id="${id}"]`)).toHaveCount(1);
    }
  });
}

for (const language of ['en', 'ro']) {
  test(`no two sections of a place’s Overview have the same name (${language})`, async ({
    page,
  }) => {
    await page.goto(`/${language}/places/${giurgiu()}`);
    await expect(page.locator('#place-overview-glance')).toBeVisible();
    await expect(page.locator('#place-in-short')).toBeVisible();
    await button(page).click();
    const links = page.locator('lx-on-this-page-list').getByRole('link');
    await expect(links.first()).toBeVisible();
    const names = (await links.allInnerTexts()).map((name) => name.trim());
    expect(names.length).toBeGreaterThanOrEqual(3);
    expect(names.filter((name, i) => names.indexOf(name) !== i)).toEqual([]);
  });
}
