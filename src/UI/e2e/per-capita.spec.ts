import type { Page } from '@playwright/test';
import { audit } from './axe';
import { expect, formatted, mapReady, param, published, test } from './fixtures';

// Per inhabitant and per km² on Explore (wave 11, ADR-0030 amendment): computed in the browser from published values.
// Expected numbers come from the published rows, never from literals.

const DATASET = 'ro-school-network';
const INDICATOR = 'education_units';
const POPULATION = 'ro-population-nuts3/population';
const county = () => published.entity('nuts3', 'Cluj');

/** The county's published value and the population of the same year (the school network's 2025-2026 → 2025). */
function inputs() {
  const id = county().id;
  const value = published.value(DATASET, INDICATOR, id, '2025-2026');
  const population = published.value('ro-population-nuts3', 'population', id, '2025');
  return { value, population };
}

test('shows a county value per inhabitant, marked computed, equal to value ÷ population × scale', async ({
  page,
}) => {
  const { value, population } = inputs();
  await page.goto(
    `explore?dataset=${DATASET}&indicator=${INDICATOR}&values=capita&pop=${POPULATION}`,
  );
  await mapReady(page);

  // The select and the legend title say what is shown.
  await expect(page.getByRole('combobox', { name: 'Values' })).toContainText('Per inhabitant');
  expect(param(page, 'values')).toBe('capita');
  expect(param(page, 'pop')).toBe(POPULATION);
  const legend = page.locator('body');
  await expect(legend).toContainText('(computed)');
  await expect(legend).toContainText('population 2025');

  // The scale is named in the label: "per 1,000 inhabitants", "per 100,000 inhabitants" or "per inhabitant".
  const text = (await page.locator('body').innerText()).match(/per ([\d,]+ )?inhabitants?/);
  const scale = text?.[1] ? Number(text[1].replace(/,/g, '')) : 1;
  expect([1, 1000, 100000]).toContain(scale);
  const expected = (value / population) * scale;

  const table = page.locator('lx-geo-value-table');
  await table.getByPlaceholder('Filter by name').fill(county().name);
  const row = table.locator('tr', { hasText: county().name }).first();
  const shown = (await row.innerText()).replace(/,/g, '');
  const numbers = (shown.match(/\d+(\.\d+)?/g) ?? []).map(Number);
  // The table rounds to 0, 1 or 2 decimals: the closest decimals the rounding allows.
  expect(
    numbers.some(
      (n) => Math.abs(n - expected) <= 0.0051 + (expected >= 100 ? 0.5 : expected >= 10 ? 0.05 : 0),
    ),
  ).toBe(true);
});

test('offers per km² for a sum at the county level and writes values=km2 in the link', async ({
  page,
}) => {
  await page.goto(`explore?dataset=${DATASET}&indicator=${INDICATOR}`);
  await mapReady(page);
  await page.getByRole('combobox', { name: 'Values' }).click();
  await expect(page.getByRole('option', { name: 'Per inhabitant' })).toBeVisible();
  await page.getByRole('option', { name: 'Per km²' }).click();
  await expect(page.locator('body')).toContainText('per km²');
  await expect(page.locator('body')).toContainText('(computed)');
  expect(param(page, 'values')).toBe('km2');
});

test('never offers per inhabitant for a population indicator itself', async ({ page }) => {
  await page.goto('explore?dataset=ro-population-nuts3&indicator=population');
  await mapReady(page);
  // The change map is offered (when the indicator has earlier periods), never a division by itself.
  const values = page.getByRole('combobox', { name: 'Values' });
  if ((await values.count()) > 0) {
    await values.click();
    await expect(page.getByRole('option', { name: 'As published' })).toBeVisible();
    await expect(page.getByRole('option', { name: 'Per inhabitant' })).toHaveCount(0);
    await expect(page.getByRole('option', { name: 'Per km²' })).toHaveCount(0);
    await page.keyboard.press('Escape');
  }
});

test('passes the accessibility audit while showing per inhabitant', async ({ page }) => {
  await page.goto(
    `explore?dataset=${DATASET}&indicator=${INDICATOR}&values=capita&pop=${POPULATION}`,
  );
  await mapReady(page);
  await expect(page.locator('body')).toContainText('(computed)');
  await audit(page);
});

test.describe('Explore drill-down table', () => {
  // The population dataset must hold the municipalities too: one choice divides the county map and the drill-down.
  const UAT_POPULATION = 'ro-population-uat/population_domicile';

  test('shows a municipality per inhabitant in the drill-down table, equal to value ÷ population × scale', async ({
    page,
  }) => {
    const uat = published.entity('lau', 'Municipiul Cluj-Napoca');
    const value = published.value(DATASET, INDICATOR, uat.id, '2025-2026');
    const population = published.value('ro-population-uat', 'population_domicile', uat.id, '2025');
    await page.goto(
      `explore?dataset=${DATASET}&indicator=${INDICATOR}&values=capita&pop=${UAT_POPULATION}` +
        `&level=nuts3&place=${uat.parentId}&tab=uat`,
    );
    await mapReady(page);
    await expect(page.getByRole('tab', { selected: true })).toContainText('Municipalities in');
    const table = page.locator('lx-geo-value-table').last();
    await expect(table).toContainText('(computed)');
    await table.getByPlaceholder('Filter by name').fill(uat.name);
    const row = table.locator('tr', { hasText: uat.name }).first();
    await expect(row).toBeVisible();
    const text = (await page.locator('body').innerText()).match(/per ([\d,]+ )?inhabitants?/);
    const scale = text?.[1] ? Number(text[1].replace(/,/g, '')) : 1;
    const expected = (value / population) * scale;
    const numbers = ((await row.innerText()).replace(/,/g, '').match(/\d+(\.\d+)?/g) ?? []).map(
      Number,
    );
    expect(
      numbers.some(
        (n) =>
          Math.abs(n - expected) <= 0.0051 + (expected >= 100 ? 0.5 : expected >= 10 ? 0.05 : 0),
      ),
    ).toBe(true);
  });
});

test.describe('Explore drill-down with a county-only population (ADR-0057)', () => {
  test('divides the municipalities by their own population and says so, never a row of "–"', async ({
    page,
  }) => {
    const uat = published.entity('lau', 'Municipiul Cluj-Napoca');
    const value = published.value(DATASET, INDICATOR, uat.id, '2025-2026');
    // The municipalities' own population, found from the catalog's concepts: by domicile in the value's year.
    const population = published.value('ro-population-uat', 'population_domicile', uat.id, '2025');
    const name = (id: string) => {
      const d = published.dataset(id);
      return `${d.indicators[0].name} (${d.title})`;
    };
    await page.goto(
      `explore?dataset=${DATASET}&indicator=${INDICATOR}&values=capita&pop=${POPULATION}` +
        `&level=nuts3&place=${uat.parentId}&tab=uat`,
    );
    await mapReady(page);
    expect(param(page, 'pop')).toBe(POPULATION);
    await expect(page.locator('.drill-notice')).toHaveText(
      `${name('ro-population-nuts3')} is not published for these places; they are divided by their own ` +
        `${name('ro-population-uat')}.`,
    );
    const table = page.locator('lx-geo-value-table').last();
    await expect(table).toContainText('(computed)');
    await table.getByPlaceholder('Filter by name').fill(uat.name);
    const row = table.locator('tr', { hasText: uat.name }).first();
    await expect(row).toBeVisible();
    const text = (await table.innerText()).match(/per ([\d,]+ )?inhabitants?/);
    const scale = text?.[1] ? Number(text[1].replace(/,/g, '')) : 1;
    const expected = (value / population) * scale;
    const numbers = ((await row.innerText()).replace(/,/g, '').match(/\d+(\.\d+)?/g) ?? []).map(
      Number,
    );
    expect(
      numbers.some(
        (n) =>
          Math.abs(n - expected) <= 0.0051 + (expected >= 100 ? 0.5 : expected >= 10 ? 0.05 : 0),
      ),
    ).toBe(true);
    await audit(page);
  });
});

test.describe("God's Eye", () => {
  const panel = (page: Page) => page.locator('.layers');
  const dossier = (page: Page) => page.getByRole('complementary', { name: 'Place details' });

  test('shows per inhabitant from the values select, marked computed, with its inputs in the place details', async ({
    page,
  }) => {
    const { value } = inputs();
    await page.goto(`gods-eye?layer=${DATASET}/${INDICATOR}&place=${county().id}`);
    await mapReady(page);
    await panel(page).getByRole('combobox', { name: 'Values' }).click();
    await page.getByRole('option', { name: 'Per inhabitant' }).click();
    await expect.poll(() => param(page, 'values')).toBe('capita');
    // The population the select offers first, as the link names it, in the same year (2025-2026 → 2025).
    await expect.poll(() => param(page, 'pop')).not.toBeNull();
    const [popDataset, popIndicator] = param(page, 'pop')!.split('/');
    const population = published.value(popDataset, popIndicator, county().id, '2025');

    // The legend says what is shown, and that it is computed.
    const legend = panel(page).locator('lx-map-legend');
    await expect(legend).toContainText('(computed)');
    await expect(legend).toContainText('population 2025');

    // The place details name both published inputs of the value on the map.
    const note = dossier(page).locator('li.active');
    await expect(note).toContainText('(computed)');
    await expect(note).toContainText(
      `computed from ${formatted(value, 0)} units and ${formatted(population, 0)}`,
    );
    await expect(note).toContainText('2025)');
  });
});
