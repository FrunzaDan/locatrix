import type { Page } from '@playwright/test';
import { expect, formatted, mapReady, published, test } from './fixtures';

// Explore by county and by municipality (UAT). Expected values come from the published data.

const SCHOOLS = 'dataset=ro-school-network&indicator=education_units';

test('maps counties by default and loads municipality boundaries only when asked', async ({
  page,
}) => {
  const lau: string[] = [];
  page.on('request', (r) => r.url().includes('boundaries-lau') && lau.push(r.url()));
  await page.goto(`explore?${SCHOOLS}`);
  await mapReady(page);
  await expect(page.getByRole('tab', { name: 'Counties' })).toBeVisible();
  // Exact: the legend's strip also says "Values of 42 counties, …" to screen readers.
  await expect(
    page.getByText(`${published.count('nuts3')} counties`, { exact: true }),
  ).toBeVisible();
  expect(lau).toEqual([]);

  await page.getByRole('radio', { name: 'Municipality (UAT)' }).click();
  await expect(page.getByRole('tab', { name: 'Municipalities' })).toBeVisible();
  await expect(
    page.getByText(`${formatted(published.count('lau'), 0)} municipalities`, { exact: true }),
  ).toBeVisible();
  // Drawn from the vector tiles (ADR-0016 amendment); the GeoJSON is only downloaded for an export.
  await expect.poll(() => lau.filter((u) => u.endsWith('.pmtiles')).length).toBeGreaterThan(0);
  expect(lau.filter((u) => u.endsWith('.geojson'))).toEqual([]);
});

test('filters municipalities by name and shows one with its rank among all of them', async ({
  page,
}) => {
  const uat = published.entity('lau', 'Municipiul Cluj-Napoca');
  const units = published.value('ro-school-network', 'education_units', uat.id, '2025-2026');
  const total = formatted(published.count('lau'), 0);

  await page.goto(`explore?${SCHOOLS}&level=lau`);
  await mapReady(page);
  await page.getByLabel('Filter municipalities by name').fill('cluj-nap');
  // Exact: the filter's live region repeats the count with the query ("… match “cluj-nap”").
  await expect(page.getByText(`1 of ${total} municipalities`, { exact: true })).toBeVisible();
  await page.getByRole('cell', { name: uat.name, exact: true }).click();

  const panel = page.locator('lx-entity-panel');
  await expect(panel.getByRole('heading', { level: 2 })).toHaveText(uat.name);
  await expect(panel).toContainText('municipiu · urban · Cluj');
  await expect(panel).toContainText(`${formatted(units, 0)} units`);
  await expect(panel).toContainText(`of ${total}`);
});

test('keeps the county map for a dataset that has no municipality values', async ({ page }) => {
  await page.goto('explore?dataset=ro-gdp-nuts3&indicator=gdp_per_inhabitant&level=lau');
  await mapReady(page);
  await expect(page.getByRole('radio', { name: 'Municipality (UAT)' })).toBeDisabled();
  await expect(page.getByRole('tab', { name: 'Counties' })).toBeVisible();
});

test('drills into the municipalities of a county from the county map', async ({ page }) => {
  const county = published.entity('nuts3', 'Cluj');
  const uats = published.entities().filter((e) => e.parentId === county.id);
  await page.goto(`explore?${SCHOOLS}`);
  await page.getByLabel('Filter counties by name').fill(county.name);
  await page.getByRole('cell', { name: county.name, exact: true }).click();
  await page.getByRole('tab', { name: `Municipalities in ${county.name}` }).click();
  await expect(page.getByText(`${uats.length} municipalities`)).toBeVisible();
});

test('says in words which values the source flags, in the table, its legend and the CSV', async ({
  page,
}) => {
  const gdp = published.dataset('ro-gdp-nuts3');
  const indicator = 'gdp_per_inhabitant';
  const counties = new Set(
    published
      .entities()
      .filter((e) => e.level === 'nuts3')
      .map((e) => e.id),
  );
  const rows = published.rows(gdp.id).filter((r) => r[0] === indicator && counties.has(r[1]));
  const latest = rows
    .map((r) => r[2])
    .sort()
    .at(-1)!;
  const flagged = rows.find((r) => r[2] === latest && r[4]);
  test.skip(!flagged, `No county value of ${indicator} in ${latest} carries a source flag`);
  const [, geoId, , value, code] = flagged!;
  const label = gdp.flags!.find((f) => f.code === code)!.label!;
  const name = published.entities().find((e) => e.id === geoId)!.name;

  await page.goto(`explore?dataset=${gdp.id}&indicator=${indicator}`);
  const table = page.locator('lx-geo-value-table');
  await table.getByPlaceholder('Filter by name').fill(name);
  const row = table.locator('tr', { hasText: name }).first();
  await expect(row).toContainText(formatted(value, 0));
  await expect(row.locator('lx-value-flag')).toContainText(label);
  await expect(table.locator('.flag-legend')).toContainText(`${code} = ${label}`);

  const download = page.waitForEvent('download');
  await table.getByRole('button', { name: 'CSV' }).click();
  const csv = await (await download).createReadStream();
  const text = await new Promise<string>((resolve) => {
    let data = '';
    csv.on('data', (chunk) => (data += String(chunk)));
    csv.on('end', () => resolve(data));
  });
  expect(text).toContain(',flag,flag_meaning,');
  expect(text).toContain(`,${code},${label},`);
});

const notice = (page: Page) => page.locator('lx-link-notice [role="status"]');
const param = (page: Page, key: string) => new URL(page.url()).searchParams.get(key);

test('reopens the period and the selected county of a link, and keeps them in the URL', async ({
  page,
}) => {
  const gdp = published.dataset('ro-gdp-nuts3');
  const indicator = 'gdp_per_inhabitant';
  const county = published.entity('nuts3', 'Cluj');
  const periods = published
    .rows(gdp.id)
    .filter((r) => r[0] === indicator && r[1] === county.id)
    .map((r) => r[2])
    .sort();
  // The earliest period, so the latest (shown by default) cannot pass for it.
  const period = periods[0];
  await page.goto(
    `explore?dataset=${gdp.id}&indicator=${indicator}&level=nuts3&period=${period}&place=${county.id}`,
  );
  await mapReady(page);
  await expect(page.locator('lx-entity-panel').getByRole('heading', { level: 2 })).toHaveText(
    county.name,
  );
  await expect(page.getByRole('combobox', { name: 'Period' })).toContainText(period);
  await expect(notice(page)).toHaveCount(0);
  await expect.poll(() => param(page, 'place')).toBe(county.id);
  expect(param(page, 'period')).toBe(period);
});

test('opens a municipality by a former id and rewrites the link to its current id', async ({
  page,
}) => {
  const renamed = published
    .entities()
    .map((e) => e as typeof e & { formerIds?: string[] })
    .find((e) => e.level === 'lau' && e.formerIds?.length);
  test.skip(!renamed, 'No municipality in the published geography has a former id');
  const former = renamed!.formerIds![0];
  await page.goto(`explore?${SCHOOLS}&level=lau&place=${former}`);
  await mapReady(page);
  await expect(page.locator('lx-entity-panel').getByRole('heading', { level: 2 })).toHaveText(
    renamed!.name,
  );
  await expect(notice(page)).toHaveCount(0);
  await expect.poll(() => param(page, 'place')).toBe(renamed!.id);
});

test('says which period and place of a link could not be used, and drops them from the URL', async ({
  page,
}) => {
  await page.goto(`explore?${SCHOOLS}&period=1800&place=NOWHERE`);
  await mapReady(page);
  await expect(notice(page)).toContainText('has no values for “1800”; showing');
  await expect(notice(page)).toContainText('“NOWHERE” is not a place on this map.');
  await expect.poll(() => param(page, 'period')).not.toBe('1800');
  expect(param(page, 'place')).toBeNull();
});

test('puts the category filter and the drill-down tab in the link, and reopens them', async ({
  page,
}) => {
  const county = published.entity('nuts3', 'Cluj');
  const dataset = published.dataset('ro-school-network');
  const category = dataset.category;
  await page.goto(`explore?${SCHOOLS}&level=nuts3&place=${county.id}&tab=uat&category=${category}`);
  await mapReady(page);
  await expect(page.getByRole('tab', { name: `Municipalities in ${county.name}` })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(notice(page)).toHaveCount(0);
  expect(param(page, 'tab')).toBe('uat');
  expect(param(page, 'category')).toBe(category);

  // Back to the ranking: the default is left out of the link.
  await page.getByRole('tab', { name: 'Counties' }).click();
  await expect.poll(() => param(page, 'tab')).toBeNull();
  expect(param(page, 'category')).toBe(category);

  // A value that is no tab and a category the catalog does not have: a notice each, and the link is corrected.
  await page.goto(`explore?${SCHOOLS}&tab=nonsense&category=nonsense`);
  await mapReady(page);
  await expect(notice(page)).toContainText('“nonsense” is not a tab; showing the ranking.');
  await expect(notice(page)).toContainText('“nonsense” is not a category; showing all categories.');
  await expect.poll(() => param(page, 'tab')).toBeNull();
  expect(param(page, 'category')).toBeNull();
});
