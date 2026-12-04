import type { Download, Locator, Page } from '@playwright/test';
import { audit } from './axe';
import { expect, formatted, mapReady, param, published, test } from './fixtures';

// The difference view (wave 13, ADR-0030 amendment): "Difference since …" computes value(b) − value(a) for a share
// in percentage points ("pp"), marked "(computed)" with both periods in the legend, the table, the URL and the CSV.
// Expected values are read from the built data.

const DATASET = 'ro-population-structure-nuts3';
const INDICATOR = 'share_aged_65_plus';
const LEVEL = 'nuts3';

/** Two periods of a county's published values, the later one the latest, and the difference between them. */
function countyDifference(countyName: string) {
  const county = published.entity(LEVEL, countyName);
  const rows = published
    .rows(DATASET)
    .filter((r) => r[0] === INDICATOR && r[1] === county.id)
    .sort((x, y) => x[2].localeCompare(y[2]));
  const to = rows.at(-1)!;
  const from = rows.at(-4)!;
  const country = (p: string) => published.value(DATASET, INDICATOR, 'RO', p);
  return {
    countryDifference: `${formatted(country(to[2]) - country(from[2]), 1)} pp`,
    county,
    from: from[2],
    to: to[2],
    a: from[3],
    b: to[3],
    difference: `${formatted(to[3] - from[3], 1)} pp`,
    default: rows.at(-2)![2],
  };
}

async function pickDifference(page: Page, scope: Locator, from: string): Promise<void> {
  await scope.getByRole('combobox', { name: 'Values' }).click();
  await page.getByRole('option', { name: 'Difference since …' }).click();
  await scope.getByRole('combobox', { name: 'Since' }).click();
  await page.getByRole('option', { name: from, exact: true }).click();
}

async function text(download: Download): Promise<string> {
  const stream = await download.createReadStream();
  return new Promise<string>((resolve) => {
    let data = '';
    stream.on('data', (chunk) => (data += String(chunk)));
    stream.on('end', () => resolve(data));
  });
}

test('Explore maps the difference in points since a chosen period, and the CSV has the three columns', async ({
  page,
}) => {
  const c = countyDifference('Cluj');
  await page.goto(`explore?dataset=${DATASET}&indicator=${INDICATOR}&level=${LEVEL}`);
  await mapReady(page);
  await pickDifference(page, page.locator('lx-value-view-control'), c.from);

  const label = `Difference ${c.from}–${c.to} (computed)`;
  await expect(page.locator('lx-map-legend')).toContainText(label);
  await expect(page.locator('lx-map-legend')).toContainText(`Romania: ${c.countryDifference}`);
  await expect.poll(() => param(page, 'values')).toBe('diff');
  await expect.poll(() => param(page, 'from')).toBe(c.from);

  const table = page.locator('lx-geo-value-table');
  await expect(table.locator('th').filter({ hasText: label })).toHaveCount(1);
  await table.getByPlaceholder('Filter by name').fill(c.county.name);
  await expect(table.locator('tr', { hasText: c.county.name }).first()).toContainText(c.difference);

  const download = page.waitForEvent('download');
  await table.getByRole('button', { name: 'CSV' }).click();
  const csv = await text(await download);
  const header = csv.split('\n').find((l) => l.includes('flag_meaning'))!;
  expect(header).toContain(`value (${label})`);
  expect(header).toContain(`"value_a (${c.from}, published)","value_b (${c.to}, published)"`);
  const row = csv.split('\n').find((l) => l.includes(`,${c.county.id},`))!;
  expect(row).toContain(`,${c.a},${c.b},`);
  expect(csv).toContain('Left out:');
  await audit(page);

  await page.reload();
  await mapReady(page);
  await expect(page.locator('lx-map-legend')).toContainText(label);
  await expect(page.getByRole('combobox', { name: 'Values' })).toContainText('Difference since …');
  expect(param(page, 'from')).toBe(c.from);
});

test('a bad "from" falls back to the latest earlier period with a notice', async ({ page }) => {
  const c = countyDifference('Cluj');
  await page.goto(
    `explore?dataset=${DATASET}&indicator=${INDICATOR}&level=${LEVEL}&values=diff&from=1900`,
  );
  await mapReady(page);
  await expect(page.locator('lx-link-notice [role="status"]')).toContainText(
    'values=diff&from=1900',
  );
  await expect(page.locator('lx-map-legend')).toContainText(
    `Difference ${c.default}–${c.to} (computed)`,
  );
  await expect.poll(() => param(page, 'from')).toBe(c.default);
});

test("God's Eye maps the difference from a link, with both periods in the legend", async ({
  page,
}) => {
  const c = countyDifference('Cluj');
  await page.goto(
    `gods-eye?layer=${DATASET}/${INDICATOR}&place=${c.county.id}&values=diff&from=${c.from}`,
  );
  await mapReady(page);
  const label = `Difference ${c.from}–${c.to} (computed)`;
  await expect(page.locator('.layers lx-map-legend')).toContainText(label);
  await expect(page.locator('.layers').getByRole('combobox', { name: 'Since' })).toContainText(
    c.from,
  );
  const dossier = page.getByRole('complementary', { name: 'Place details' });
  await expect(dossier.locator('.active-note')).toContainText(`${label}: ${c.difference}`);
  await audit(page);
});
