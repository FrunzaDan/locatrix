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

test('drills into the municipalities of a county from the county map', async ({ page }) => {
  const county = published.entity('nuts3', 'Cluj');
  const uats = published.entities().filter((e) => e.parentId === county.id);
  await page.goto(`explore?${SCHOOLS}`);
  await page.getByLabel('Filter counties by name').fill(county.name);
  await page.getByRole('cell', { name: county.name, exact: true }).click();
  await page.getByRole('tab', { name: `Municipalities in ${county.name}` }).click();
  await expect(page.getByText(`${uats.length} municipalities`)).toBeVisible();
  await expect.poll(() => param(page, 'tab')).toBe('uat');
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

const param = (page: Page, key: string) => new URL(page.url()).searchParams.get(key);
