import { audit } from './axe';
import { expect, published, test } from './fixtures';

// From a figure to what the Analytics tabs say about it (ADR-0125): every link opens its tab on that figure, and no
// tab refuses it.

const GDP = 'ro-gdp-nuts3/gdp_per_inhabitant';
const UNEMPLOYMENT = 'dataset=ro-registered-unemployment&indicator=unemployment_rate';
/** The address key that holds the figure, per tab. */
const KEYS: Record<string, string> = {
  relations: 'rind',
  groups: 'gind',
  gaps: 'gapind',
  clusters: 'clind',
  standouts: 'soind',
};

test('each question under a figure on Explore opens its tab on that figure', async ({ page }) => {
  test.setTimeout(120_000);
  const place = published.entity('nuts3', 'Cluj').id;
  const explore = `explore?${UNEMPLOYMENT}&level=nuts3&place=${place}`;
  await page.goto(explore);
  const links = page.getByTestId('analytics-links').locator('a');
  // The question about the place comes last, once the file it needs is read.
  await expect(links).toHaveCount(5, { timeout: 20_000 });
  const questions = await links.evaluateAll((all) =>
    all.map((a) => a.getAttribute('data-question') ?? ''),
  );
  for (const question of questions) {
    await page.locator(`[data-question="${question}"]`).click({ timeout: 20_000 });
    await expect(page).toHaveURL(new RegExp(`tab=${question}`));
    await expect(page.getByRole('tab', { selected: true })).toBeVisible();
    // Once the tab has written its own state back, the figure is still the one asked for.
    await expect(page.locator('lx-view-state[skeleton]')).toHaveCount(0, { timeout: 20_000 });
    await expect(page.locator('.link-notice[role="status"]')).toHaveCount(0);
    expect(new URL(page.url()).searchParams.get(KEYS[question])).toBe(
      'ro-registered-unemployment/unemployment_rate',
    );
    await page.goBack();
    await expect(page).toHaveURL(/\/explore\?/);
  }
});

test("a value's details ask about it, and close when a question is followed", async ({ page }) => {
  const place = published.entity('nuts3', 'Cluj').id;
  await page.goto(`places/${place}#value-${GDP}`);
  const row = page.locator(`[id="value-${GDP}"]`);
  await row.getByTestId('value-details').first().click({ timeout: 20_000 });
  const dialog = page.getByRole('dialog');
  const relations = dialog.locator('[data-question="relations"]');
  await expect(relations).toBeVisible({ timeout: 20_000 });
  await audit(page);
  await relations.click();
  await expect(dialog).toHaveCount(0);
  await expect(page).toHaveURL(/tab=relations/);
  await expect(page.locator('lx-relations-panel')).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('.link-notice[role="status"]')).toHaveCount(0);
});

test('a total is not offered to Relations', async ({ page }) => {
  await page.goto('explore?dataset=ro-population-uat&indicator=population_domicile&level=nuts3');
  await expect(page.locator('lx-open-in').first()).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('[data-question="clusters"]')).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('[data-question="relations"]')).toHaveCount(0);
});

test('the questions fit a phone', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await page.goto(`explore?${UNEMPLOYMENT}`);
  const nav = page.getByTestId('analytics-links');
  await expect(nav).toBeVisible({ timeout: 20_000 });
  const box = (await nav.boundingBox())!;
  expect(box.x + box.width).toBeLessThanOrEqual(360);
  for (const a of await nav.locator('a').all()) {
    expect((await a.boundingBox())!.height).toBeGreaterThanOrEqual(24);
  }
});
