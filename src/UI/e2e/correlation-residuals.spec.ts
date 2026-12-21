import type { Download, Page } from '@playwright/test';
import { audit } from './axe';
import { expect, published, test } from './fixtures';

// Wave 19 (agent R): "Above or below the trend" under the 2D correlation chart and the paradox check (r inside each
// parent place). Ids and periods come from the published data, and so do the expected numbers: the spec recomputes
// the trend, the distances and the within-county r from the published observations.

const GDP = 'ro-gdp-nuts3/gdp_per_inhabitant';
const UNEMPLOYMENT = 'ro-registered-unemployment/unemployment_rate';
const OLD = 'ro-census-age-shares/share_65_plus';
const DEATHS = 'ro-vital-rates-uat/deaths_per_1000';
const HUNGARIAN = 'ro-census-2021-ethnicity/ethnicity_hungarian';

/** Values of an indicator key at a level and period, by place id. */
function values(key: string, level: string, period: string): Map<string, number> {
  const [datasetId, indicatorId] = key.split('/');
  const atLevel = new Set(
    published
      .entities()
      .filter((e) => e.level === level)
      .map((e) => e.id),
  );
  return new Map(
    published
      .rows(datasetId)
      .filter((r) => r[0] === indicatorId && r[2] === period && atLevel.has(r[1]))
      .map((r) => [r[1], r[3]] as const),
  );
}

function latest(key: string, level: string): string {
  const [datasetId, indicatorId] = key.split('/');
  const atLevel = new Set(
    published
      .entities()
      .filter((e) => e.level === level)
      .map((e) => e.id),
  );
  const periods = published
    .rows(datasetId)
    .filter((r) => r[0] === indicatorId && atLevel.has(r[1]))
    .map((r) => r[2])
    .sort();
  return periods.at(-1)!;
}

function pearson(xs: number[], ys: number[]): number | null {
  const n = xs.length;
  if (n < 3) {
    return null;
  }
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  for (let i = 0; i < n; i++) {
    sxy += (xs[i] - mx) * (ys[i] - my);
    sxx += (xs[i] - mx) ** 2;
    syy += (ys[i] - my) ** 2;
  }
  return sxx > 0 && syy > 0 ? sxy / Math.sqrt(sxx * syy) : null;
}

/** The places with both values, and each one's distance from the least-squares line (Y − line). */
function residuals(x: Map<string, number>, y: Map<string, number>, level: string) {
  const ids = published
    .entities()
    .filter((e) => e.level === level && x.has(e.id) && y.has(e.id))
    .map((e) => e.id);
  const xs = ids.map((id) => x.get(id)!);
  const ys = ids.map((id) => y.get(id)!);
  const mx = xs.reduce((a, b) => a + b, 0) / xs.length;
  const my = ys.reduce((a, b) => a + b, 0) / ys.length;
  let sxy = 0;
  let sxx = 0;
  xs.forEach((v, i) => {
    sxy += (v - mx) * (ys[i] - my);
    sxx += (v - mx) ** 2;
  });
  const slope = sxy / sxx;
  const intercept = my - slope * mx;
  return ids.map((id, i) => ({ id, residual: ys[i] - (intercept + slope * xs[i]) }));
}

async function openSection(page: Page) {
  const section = page.locator('lx-correlation-residuals');
  const summary = section.locator('summary');
  await expect(summary).toHaveText(/Above or below the trend/);
  // From the keyboard: the summary is a native toggle.
  await summary.focus();
  await page.keyboard.press('Enter');
  await expect(section.locator('table')).toBeVisible();
  return section;
}

async function text(download: Download): Promise<string> {
  const stream = await download.createReadStream();
  return new Promise<string>((resolve, reject) => {
    let data = '';
    stream.on('data', (chunk) => (data += String(chunk)));
    stream.on('end', () => resolve(data));
    stream.on('error', reject);
  });
}

test('maps each county above or below the trend, better or worse, with a table, a CSV and its credits', async ({
  page,
}) => {
  const xp = latest(GDP, 'nuts3');
  const yp = latest(UNEMPLOYMENT, 'nuts3');
  const shown = residuals(values(GDP, 'nuts3', xp), values(UNEMPLOYMENT, 'nuts3', yp), 'nuts3');
  await page.goto(
    `analytics?tab=correlation&x=${GDP}&xperiod=${xp}&y=${UNEMPLOYMENT}&yperiod=${yp}&level=nuts3`,
  );
  await expect(page.getByText('Pearson r', { exact: true })).toBeVisible();
  // Closed: nothing drawn.
  await expect(page.locator('lx-correlation-residuals lx-choropleth-map')).toHaveCount(0);

  const section = await openSection(page);
  await expect(section.locator('lx-choropleth-map canvas')).toBeVisible();
  // Unemployment is lower-is-better: the legend says better / worse than the trend predicts, never above / below.
  const legend = section.locator('.legend li');
  await expect(legend.filter({ hasText: /than the trend predicts/ }).first()).toBeVisible();
  await expect(legend.filter({ hasText: /^\s*(Above|Below) the trend/ })).toHaveCount(0);

  // Every county with both values, farthest above the line first (the published values recomputed here).
  const rows = section.locator('tbody tr');
  await expect(rows).toHaveCount(shown.length);
  const top = [...shown].sort((a, b) => b.residual - a.residual)[0];
  const topName = published.entities().find((e) => e.id === top.id)!.name;
  await expect(rows.first().locator('th')).toHaveText(topName);
  await expect(section.locator('lx-source-attribution')).toBeVisible();

  const download = page.waitForEvent('download');
  await section.locator('.table-head button').click();
  const csv = await text(await download);
  expect(csv).toContain('residual_sd');
  expect(csv).toContain(top.id);
  expect(csv).toContain('These are places, not people');
  expect(csv).toContain(published.attribution(published.dataset('ro-gdp-nuts3').sourceIds[0]));

  await audit(page);
});

test('counts the counties inside which r keeps its sign, at municipality level', async ({
  page,
}) => {
  const x = values(OLD, 'lau', '2021');
  const y = values(DEATHS, 'lau', '2021');
  const entities = new Map(published.entities().map((e) => [e.id, e] as const));
  const ids = [...x.keys()].filter((id) => y.has(id));
  const overall = pearson(
    ids.map((id) => x.get(id)!),
    ids.map((id) => y.get(id)!),
  )!;
  const byCounty = new Map<string, string[]>();
  for (const id of ids) {
    const parent = entities.get(id)?.parentId;
    if (parent) {
      byCounty.set(parent, [...(byCounty.get(parent) ?? []), id]);
    }
  }
  const rs = [...byCounty.values()]
    .filter((list) => list.length >= 8)
    .map((list) =>
      pearson(
        list.map((id) => x.get(id)!),
        list.map((id) => y.get(id)!),
      ),
    )
    .filter((r): r is number => r !== null);
  const same = rs.filter((r) => Math.sign(r) === Math.sign(overall)).length;

  await page.goto(
    `analytics?tab=correlation&x=${OLD}&xperiod=2021&y=${DEATHS}&yperiod=2021&level=lau`,
  );
  const chip = page.locator('lx-correlation-stat').filter({ hasText: 'Same sign in' });
  await expect(chip.locator('.value')).toHaveText(`${same} of ${rs.length} counties`);
  // Most counties keep the sign here, so no "other way" sentence.
  if (same * 2 >= rs.length) {
    await expect(page.locator('.reading-lines li', { hasText: 'goes the other way' })).toHaveCount(
      0,
    );
  }

  // The municipality map is drawn from the tiles; every municipality with both values is in the table.
  const section = await openSection(page);
  await expect(section.locator('lx-choropleth-map canvas')).toBeVisible();
  await expect(section.locator('tbody tr')).toHaveCount(ids.length);
  // More deaths per 1,000 is worse (ADR-0097): better / worse than the trend predicts, never above / below.
  const legend = section.locator('.legend li');
  await expect(legend.filter({ hasText: /than the trend predicts/ }).first()).toBeVisible();
  await expect(legend.filter({ hasText: /^\s*(Above|Below) the trend/ })).toHaveCount(0);
});

test('for sensitive data lists only the places the chart names, alphabetically, without colouring the rest', async ({
  page,
}) => {
  const xp = '2021';
  await page.goto(
    `analytics?tab=correlation&x=${GDP}&xperiod=${xp}&y=${HUNGARIAN}&yperiod=2021&level=nuts3`,
  );
  await expect(page.getByText('Pearson r', { exact: true })).toBeVisible();
  const named = (await page.locator('.extremes li a').allTextContents()).map((t) => t.trim());
  const section = await openSection(page);
  const names = (await section.locator('tbody th').allTextContents()).map((t) => t.trim());
  expect(names).toEqual([...named].sort((a, b) => a.localeCompare(b, 'en')));
  await expect(section.locator('thead th', { hasText: /^\s*Side\s*$/ })).toHaveCount(1);
  await expect(
    section.locator('.legend li', { hasText: 'Not named on the chart as far from the trend' }),
  ).toBeVisible();
});
