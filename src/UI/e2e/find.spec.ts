import { audit } from './axe';
import { expect, param, published, test } from './fixtures';

// Find places (UX wave 7, ADR-0080): `/find?level=<level>&c=<dataset>.<indicator>:<op>[:<number>],…`. A search built in
// the UI is written to the address, the address reopens it, and a result opens its place. The county level is used:
// its boundaries are one light file, so the map draws without "Show map".

const LEVEL = 'nuts3';

test('builds a search in the UI, keeps it in the address and opens a result', async ({ page }) => {
  const counties = published.count(LEVEL);
  await page.goto(`find?level=${LEVEL}`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Find places');
  // The empty state: a how-to and example searches built from the featured indicators.
  await expect(page.locator('.how-to')).toContainText('Add a condition');
  await expect(page.locator('.examples a').first()).toHaveAttribute('href', /\/find\?level=/);

  // One condition: the first featured indicator, in its highest tenth.
  await page.getByRole('button', { name: 'Add condition' }).click();
  await expect.poll(() => param(page, 'c')).toMatch(/^[a-z0-9-]+\.[A-Za-z0-9_]+:top-tenth$/);
  const condition = page.locator('lx-find-condition');
  await expect(condition).toHaveCount(1);
  await expect(condition).toContainText('Latest period:');
  await expect(condition.locator('lx-source-chip')).toBeVisible();

  const count = page.locator('.results .count');
  await expect(count).toContainText(new RegExp(`of ${counties} .* meet every condition`));
  const matches = Number((await count.textContent())?.match(/^\s*(\d+)/)?.[1]);
  // The highest tenth: about a tenth of the counties with a value (⌈n/10⌉ and ties).
  expect(matches).toBeGreaterThan(0);
  expect(matches).toBeLessThanOrEqual(Math.ceil(counties / 10) + 2);
  await expect(page.locator('lx-find-results tbody tr')).toHaveCount(matches);
  await expect(page.locator('lx-find-map path.place')).toHaveCount(counties);

  // A second condition through the menu: above the country's value.
  await page.getByRole('button', { name: 'Add condition' }).click();
  await expect(condition).toHaveCount(2);
  await condition.nth(1).getByRole('combobox', { name: 'Test' }).click();
  const above = page.getByRole('option', { name: /^above the value of / });
  if ((await above.count()) > 0) {
    await above.click();
    await expect.poll(() => param(page, 'c')).toMatch(/,.+:gt-country$/);
  } else {
    await page.keyboard.press('Escape');
  }

  // The address reopens the same search, with no notice.
  const link = page.url();
  const shown = await count.textContent();
  await page.goto('about');
  await page.goto(link);
  await expect(page.locator('lx-find-condition')).toHaveCount(2);
  await expect(count).toHaveText(shown ?? '');
  await expect(page.locator('lx-link-notice [role="status"]')).toHaveCount(0);

  await audit(page);

  // A result opens its place.
  const first = page.locator('lx-find-results tbody tr th a').first();
  if ((await first.count()) > 0) {
    const name = (await first.textContent())?.trim() ?? '';
    await first.click();
    await expect(page).toHaveURL(/\/places\/[^/?#]+/);
    await expect(page.getByRole('heading', { level: 1 })).toContainText(name);
  }
});

test('a link with parts that cannot be used says so and keeps the rest', async ({ page }) => {
  await page.goto(`find?level=nowhere&c=nope.nothing:gt:1,also-bad`);
  const notice = page.locator('lx-link-notice [role="status"]');
  await expect(notice).toContainText('Parts of this link could not be used.');
  await expect(page.locator('lx-link-notice')).toContainText(
    '“nowhere” is not a level with values',
  );
  await expect(page.locator('lx-link-notice')).toContainText('“also-bad” is not a condition');
  await expect(page.locator('lx-find-condition')).toHaveCount(0);
  await audit(page);
});
