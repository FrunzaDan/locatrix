import { audit } from './axe';
import { expect, param, published, test } from './fixtures';

// The Analytics "Gaps" tab (wave 20b, agent A1): Gini and the fifths per period of a ranked indicator, the Lorenz curve,
// and "Did the places behind catch up?" with ρ, n and ρ with size held fixed. Expected numbers come from the published
// data, computed here the same way (unweighted, each county once).

const GDP = 'ro-gdp-nuts3/gdp_per_inhabitant';
const JUSTICE = 'ro-domestic-violence-victims-county/domestic_violence_victims_rate';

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

function gini(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const total = sorted.reduce((s, v) => s + v, 0);
  const weighted = sorted.reduce((s, v, i) => s + (i + 1) * v, 0);
  return (2 * weighted) / (sorted.length * total) - (sorted.length + 1) / sorted.length;
}

function ranks(values: number[]): number[] {
  const order = values.map((v, i) => [v, i] as const).sort((a, b) => a[0] - b[0]);
  const result: number[] = [];
  for (let i = 0; i < order.length;) {
    let j = i;
    while (j + 1 < order.length && order[j + 1][0] === order[i][0]) {
      j++;
    }
    for (let k = i; k <= j; k++) {
      result[order[k][1]] = (i + j) / 2 + 1;
    }
    i = j + 1;
  }
  return result;
}

function spearman(xs: number[], ys: number[]): number {
  const rx = ranks(xs);
  const ry = ranks(ys);
  const mean = (a: number[]) => a.reduce((s, v) => s + v, 0) / a.length;
  const mx = mean(rx);
  const my = mean(ry);
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  rx.forEach((x, i) => {
    sxy += (x - mx) * (ry[i] - my);
    sxx += (x - mx) ** 2;
    syy += (ry[i] - my) ** 2;
  });
  return sxy / Math.sqrt(sxx * syy);
}

test('measures the gap between counties at every period and draws the Lorenz curve', async ({
  page,
}) => {
  await page.goto(`analytics?tab=gaps&gapind=${GDP}&gaplevel=nuts3`);
  const panel = page.locator('lx-gaps-panel');
  const byPeriod = countyValues('ro-gdp-nuts3', 'gdp_per_inhabitant');
  const periods = [...byPeriod.keys()].sort();
  await expect(panel.locator('.gaps-table tbody tr')).toHaveCount(periods.length);
  const first = panel.locator('.gaps-table tbody tr').first();
  await expect(first.locator('th')).toHaveText(periods[0]);
  await expect(first.locator('td').nth(0)).toHaveText(String(byPeriod.get(periods[0])!.size));
  // Columns: n, mean, CV, Gini, bottom, top, ratio, gap.
  await expect(first.locator('td').nth(3)).toHaveText(
    gini([...byPeriod.get(periods[0])!.values()]).toFixed(3),
  );
  await expect.poll(() => param(page, 'gapmeasure')).toBe('gini');
  expect(param(page, 'gapperiod')).toBe(periods.at(-1));
  await expect(panel.locator('lx-line-chart canvas').first()).toBeVisible();
  await expect(panel.locator('lx-lorenz-chart canvas').first()).toBeVisible();
  await expect(panel.locator('.caveats').first()).toContainText(
    'highest and lowest values at each period',
  );
  await expect(panel.locator('lx-source-attribution')).toContainText(
    published.attribution('eurostat'),
  );
  // The measure switch writes its key.
  await panel.getByRole('radio', { name: 'Coefficient of variation' }).click();
  await expect.poll(() => param(page, 'gapmeasure')).toBe('cv');
  await audit(page);
});

test('opens "Did the places behind catch up?" with ρ, n and ρ with size held fixed', async ({
  page,
}) => {
  await page.goto(`analytics?tab=gaps&gapind=${GDP}&gaplevel=nuts3`);
  const panel = page.locator('lx-gaps-panel');
  const toggle = panel.getByRole('button', { name: 'Did the places behind catch up?' });
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect.poll(() => param(page, 'gapcatch')).toBe('1');
  const byPeriod = countyValues('ro-gdp-nuts3', 'gdp_per_inhabitant');
  const periods = [...byPeriod.keys()].sort();
  expect(param(page, 'gapfrom')).toBe(periods[0]);
  expect(param(page, 'gapchange')).toBe('diff');
  const start = byPeriod.get(periods[0])!;
  const end = byPeriod.get(periods.at(-1)!)!;
  const ids = [...start.keys()].filter((id) => end.has(id));
  const rho = spearman(
    ids.map((id) => start.get(id)!),
    ids.map((id) => end.get(id)! - start.get(id)!),
  );
  const chips = panel.locator('.catch .chip');
  await expect(chips.nth(0)).toContainText(rho.toFixed(2));
  await expect(chips.nth(1)).toContainText(String(ids.length));
  await expect(chips.nth(2)).toContainText('Population density');
  await expect(chips.nth(2).locator('.chip-value')).toHaveText(/^−?-?0\.\d\d$/);
  await expect(panel.locator('lx-scatter-chart canvas').first()).toBeVisible();
  await expect(panel.locator('.catch')).toContainText('regression to the mean');
  // No verdict sentence: the result is only in the chips.
  await expect(panel.locator('.catch')).not.toContainText(/places (did|have) caught up/i);
  await audit(page);
  // % change from the link.
  await page.goto(`analytics?tab=gaps&gapind=${GDP}&gaplevel=nuts3&gapcatch=1&gapchange=pct`);
  await expect(panel.getByRole('radio', { name: '% change' })).toHaveAttribute(
    'aria-checked',
    'true',
  );
});

test('a sensitive indicator in the link is not offered and falls back with a notice', async ({
  page,
}) => {
  await page.goto(`analytics?tab=gaps&gapind=${JUSTICE}`);
  await expect(page.locator('lx-link-notice .link-notice')).toContainText(
    `“${JUSTICE}” is not an available indicator`,
  );
  await expect.poll(() => param(page, 'gapind')).not.toBe(JUSTICE);
  await expect(page.locator('lx-gaps-panel .gaps-table tbody tr').first()).toBeVisible();
});
