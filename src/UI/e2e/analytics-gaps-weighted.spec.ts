import { audit } from './axe';
import { expect, param, published, test } from './fixtures';

// The Gaps tab's "Weight by population" (wave 22, agent W): Gini, the CV, the mean and the Lorenz curve with each county
// counted by its population of the same year. Reads ro-gdp-nuts3 (GDP per inhabitant, a rate; GDP total, a total) and
// ro-population-change-nuts3 (the catalog's resident population holding every GDP year at the counties, ADR-0057).

const GDP = 'ro-gdp-nuts3/gdp_per_inhabitant';
const GDP_TOTAL = 'ro-gdp-nuts3/gdp_total';
const POPULATION = 'ro-population-change-nuts3';

/** Values of an indicator at the counties (nuts3), by period. */
function countyValues(datasetId: string, indicatorId: string): Map<string, Map<string, number>> {
  const counties = new Set(
    published
      .entities()
      .filter((e) => e.level === 'nuts3')
      .map((e) => e.id),
  );
  const byPeriod = new Map<string, Map<string, number>>();
  for (const [ind, geo, period, value] of published.rows(datasetId)) {
    if (ind === indicatorId && counties.has(geo)) {
      byPeriod.set(period, (byPeriod.get(period) ?? new Map()).set(geo, value));
    }
  }
  return byPeriod;
}

/** Σᵢ Σⱼ wᵢwⱼ|xᵢ − xⱼ| / (2 W² μ): the population-weighted Gini, computed independently of the app's Lorenz sum. */
function weightedGini(values: Map<string, number>, weights: Map<string, number>): number {
  const pairs = [...values].flatMap(([id, x]) => {
    const w = weights.get(id);
    return w !== undefined && w > 0 ? [[x, w] as const] : [];
  });
  const total = pairs.reduce((s, [, w]) => s + w, 0);
  const mean = pairs.reduce((s, [x, w]) => s + x * w, 0) / total;
  let sum = 0;
  for (const [xi, wi] of pairs) {
    for (const [xj, wj] of pairs) {
      sum += wi * wj * Math.abs(xi - xj);
    }
  }
  return sum / (2 * total * total * mean);
}

test('a shared link with gapw=1 weights Gini by the population of the same year and credits it', async ({
  page,
}) => {
  await page.goto(`analytics?tab=gaps&gapind=${GDP}&gaplevel=nuts3&gapw=1`);
  const panel = page.locator('lx-gaps-panel');
  const gdp = countyValues('ro-gdp-nuts3', 'gdp_per_inhabitant');
  const population = countyValues(POPULATION, 'population');
  const first = [...gdp.keys()].sort()[0];
  const row = panel.locator('.gaps-table tbody tr').first();
  await expect(row.locator('th')).toHaveText(first);
  // Columns: n, without population, mean, CV, Gini, bottom, top, ratio, gap.
  await expect(row.locator('td').nth(1)).toHaveText('0');
  await expect(row.locator('td').nth(4)).toHaveText(
    weightedGini(gdp.get(first)!, population.get(first)!).toFixed(3),
  );
  await expect(panel.getByRole('columnheader', { name: 'Gini (by population)' })).toBeVisible();
  await expect(panel.getByRole('checkbox', { name: 'Weight by population' })).toBeChecked();
  const dataset = published.dataset(POPULATION);
  const name = dataset.indicators.find((i) => i.id === 'population')!.name;
  await expect(panel.locator('.caveats').first()).toContainText(
    `Weights: ${name} (${dataset.title}) of the same year`,
  );
  await expect(panel.locator('.weight-source a.dataset')).toHaveAttribute(
    'href',
    new RegExp(POPULATION),
  );
  await expect(panel.locator('lx-lorenz-chart canvas').first()).toBeVisible();
  await audit(page);
});

test('the switch is off by default and writes and clears gapw from the keyboard', async ({
  page,
}) => {
  await page.goto(`analytics?tab=gaps&gapind=${GDP}&gaplevel=nuts3`);
  const panel = page.locator('lx-gaps-panel');
  const box = panel.getByRole('checkbox', { name: 'Weight by population' });
  await expect(box).not.toBeChecked();
  await expect.poll(() => param(page, 'gapmeasure')).toBe('gini');
  expect(param(page, 'gapw')).toBeNull();
  await box.focus();
  await page.keyboard.press('Space');
  await expect.poll(() => param(page, 'gapw')).toBe('1');
  await expect(panel.getByRole('columnheader', { name: 'Without population' })).toBeVisible();
  await page.keyboard.press('Space');
  await expect.poll(() => param(page, 'gapw')).toBeNull();
  await expect(panel.getByRole('columnheader', { name: 'Gini', exact: true })).toBeVisible();
});

test('a total is not weighted: the switch is off and disabled, and the link says why', async ({
  page,
}) => {
  await page.goto(`analytics?tab=gaps&gapind=${GDP_TOTAL}&gaplevel=nuts3&gapw=1`);
  await expect(page.locator('lx-link-notice .link-notice')).toContainText('for rates');
  const box = page.locator('lx-gaps-panel').getByRole('checkbox', { name: 'Weight by population' });
  await expect(box).toBeDisabled();
  await expect(box).not.toBeChecked();
  await expect.poll(() => param(page, 'gapw')).toBeNull();
});
