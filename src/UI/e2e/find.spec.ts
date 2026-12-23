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

test('a ready-made question around a place: picked, kept in the address, nearest first', async ({
  page,
}) => {
  const centre = published.entity('lau', 'Municipiul Sibiu');
  await page.goto('find?level=lau');
  // A question first: the focus goes on to the place to search around.
  await page.getByRole('link', { name: 'The basics, in the locality itself' }).click();
  await expect(page.locator('lx-find-condition')).toHaveCount(5);
  const picker = page.locator('lx-find-near input[type="search"]');
  await expect(picker).toBeFocused();
  await picker.fill('Sibiu');
  await page.locator('lx-find-near .results button').first().click();
  await expect.poll(() => param(page, 'near')).toBe(`${centre.id}:25`);

  const count = page.locator('.results .count');
  await expect(count).toHaveText(
    /^\d+ of 25 municipalities within 25 km of Municipiul Sibiu meet every condition$/,
  );
  // Measured from where people live (ADR-0105), with the source of it.
  await expect(page.locator('lx-find-near')).toContainText('between the areas where people live');
  await expect(page.locator('lx-find-near lx-source-chip')).toBeVisible();
  const results = page.locator('.layout lx-find-results');
  // The table of five conditions fits the card, without scrolling sideways.
  const scroll = results.locator('.table-scroll');
  expect(await scroll.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0);
  // The next town is the nearest, not one whose land happens to be central.
  await expect(results.locator('tbody tr th').first()).toContainText('Șelimbăr');
  const km = (await results.locator('tbody tr td:nth-of-type(2)').allTextContents()).map(
    parseFloat,
  );
  expect(km.length).toBeGreaterThan(5);
  expect(km).toEqual([...km].sort((a, b) => a - b));
  expect(Math.max(...km)).toBeLessThanOrEqual(25);
  // A place without a figure is listed apart, never left out in silence.
  await expect(page.locator('.unknown')).toContainText('at least one value is missing');
  await expect(page.locator('.unknown tbody')).toContainText('no figure');
  await audit(page);

  // The map draws the circle over the area it reaches.
  await page.getByRole('button', { name: /^Show map/ }).click();
  await expect(page.locator('lx-find-map ellipse')).toBeVisible();
  expect(await page.locator('lx-find-map path.place').count()).toBeLessThan(100);

  // A shorter distance is written to the address; the address reopens the search.
  const field = page.locator('lx-find-near input[type="number"]');
  await field.fill('12');
  await field.press('Enter');
  await expect.poll(() => param(page, 'near')).toBe(`${centre.id}:12`);
  const shown = await count.textContent();
  await page.reload();
  await expect(count).toHaveText(shown ?? '');

  // Without the distance it is the search of the whole country, as an older link opens it.
  await page.getByRole('button', { name: 'Remove the distance condition' }).click();
  await expect.poll(() => param(page, 'near')).toBeNull();
  await expect(count).toContainText(`of ${published.count('lau').toLocaleString('en')} `);
  await expect(page.locator('lx-link-notice [role="status"]')).toHaveCount(0);
});

test('a search around a place fits a narrow phone', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  const centre = published.entity('lau', 'Municipiul Sibiu');
  await page.goto(`find?level=lau&near=${centre.id}:25`);
  await expect(page.locator('.results .count')).toContainText('25 municipalities within 25 km');
  const wide = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(wide).toBeLessThanOrEqual(0);
  await audit(page);
  // The count stands above the conditions too, with a link down to the results.
  const top = page.locator('.to-results');
  await expect(top).toContainText('25 municipalities within 25 km');
  await top.getByRole('link', { name: 'See the results' }).click();
  await expect(page.locator('#find-results')).toBeInViewport();
  await expect(page.locator('#find-results')).toBeFocused();
});
