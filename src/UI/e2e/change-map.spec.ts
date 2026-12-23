import type { Download, Locator, Page } from '@playwright/test';
import { audit } from './axe';
import { expect, formatted, mapReady, param, published, test } from './fixtures';

// The change map (wave 11, ADR-0030 amendment): "Change since …" on Explore and God's Eye computes each place's
// % change (b − a) / a × 100 from two published values, marked "(computed)" in the legend, the table, the URL and the
// CSV. Expected values are read from the built data.

const GDP = 'ro-gdp-nuts3';
const INDICATOR = 'gdp_per_inhabitant';

/** Two periods of a county's published values, the later one the latest, and the % change between them. */
function countyChange(countyName: string) {
  const county = published.entity('nuts3', countyName);
  const rows = published
    .rows(GDP)
    .filter((r) => r[0] === INDICATOR && r[1] === county.id)
    .sort((x, y) => x[2].localeCompare(y[2]));
  const to = rows.at(-1)!;
  // Not the default (the latest earlier period): one picked in the "Since" select.
  const from = rows.at(-5)!;
  const [a, b] = [from[3], to[3]];
  const country = (p: string) => published.value(GDP, INDICATOR, 'RO', p);
  return {
    // The colour reference: the country's change, computed the same way.
    countryChange: `${formatted(((country(to[2]) - country(from[2])) / country(from[2])) * 100, 1)} %`,
    county,
    from: from[2],
    to: to[2],
    a,
    b,
    change: `${formatted(((b - a) / a) * 100, 1)} %`,
    default: rows.at(-2)![2],
  };
}

async function pickChange(page: Page, scope: Locator, from: string): Promise<void> {
  await scope.getByRole('combobox', { name: 'Values' }).click();
  await page.getByRole('option', { name: 'Change since …' }).click();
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

async function csvOf(page: Page, table: Locator): Promise<string> {
  const download = page.waitForEvent('download');
  await table.getByRole('button', { name: 'CSV' }).click();
  return text(await download);
}

function expectInputs(csv: string, c: ReturnType<typeof countyChange>): void {
  const header = csv.split('\n').find((l) => l.includes('flag_meaning'))!;
  expect(header).toContain(`(computed)`);
  // Quoted: the headers hold a comma.
  expect(header).toContain(`"value_a (${c.from}, published)","value_b (${c.to}, published)"`);
  const row = csv.split('\n').find((l) => l.includes(`,${c.county.id},`))!;
  expect(row).toContain(`,${c.a},${c.b},`);
  expect(csv).toContain('(b − a) / a × 100');
  expect(csv).toContain('Left out:');
}

test('Explore maps the % change since a chosen period, marked as computed, and a link keeps it', async ({
  page,
}) => {
  const c = countyChange('Cluj');
  await page.goto(`explore?dataset=${GDP}&indicator=${INDICATOR}`);
  await mapReady(page);
  await pickChange(page, page.locator('lx-value-view-control'), c.from);

  const label = `% change ${c.from}–${c.to} (computed)`;
  await expect(page.locator('lx-map-legend')).toContainText(label);
  await expect(page.locator('lx-map-legend')).toContainText(`Romania: ${c.countryChange}`);
  await expect.poll(() => param(page, 'values')).toBe('change');
  await expect.poll(() => param(page, 'from')).toBe(c.from);

  const table = page.locator('lx-geo-value-table');
  await expect(table.locator('th').filter({ hasText: label })).toHaveCount(1);
  await table.getByPlaceholder('Filter by name').fill(c.county.name);
  await expect(table.locator('tr', { hasText: c.county.name }).first()).toContainText(c.change);
  expectInputs(await csvOf(page, table), c);

  // The selected place's panel names the computed value and its inputs; the trend stays in the indicator's unit.
  await table.getByRole('cell', { name: c.county.name, exact: true }).click();
  const panel = page.locator('lx-entity-panel');
  await expect(panel.locator('.value')).toContainText(c.change);
  await expect(panel).toContainText(
    `computed from ${formatted(c.a, 0)} EUR per inhabitant in ${c.from} and ${formatted(c.b, 0)} EUR per inhabitant in ${c.to}`,
  );
  await expect(panel).toContainText(label);
  await audit(page);

  await page.reload();
  await mapReady(page);
  await expect(page.locator('lx-map-legend')).toContainText(label);
  await expect(page.getByRole('combobox', { name: 'Values' })).toContainText('Change since …');
  await expect(page.getByRole('combobox', { name: 'Since' })).toContainText(c.from);
  expect(param(page, 'from')).toBe(c.from);
});

test('Explore offers the latest earlier period first, and a bad "from" falls back with a notice', async ({
  page,
}) => {
  const c = countyChange('Cluj');
  await page.goto(`explore?dataset=${GDP}&indicator=${INDICATOR}&values=change&from=1900`);
  await mapReady(page);
  await expect(page.locator('lx-link-notice [role="status"]')).toContainText(
    'values=change&from=1900',
  );
  await expect(page.locator('lx-map-legend')).toContainText(
    `% change ${c.default}–${c.to} (computed)`,
  );
  await expect.poll(() => param(page, 'from')).toBe(c.default);
});

test("God's Eye maps the % change, with the inputs in the table, the CSV and the dossier", async ({
  page,
}) => {
  const c = countyChange('Cluj');
  await page.goto(`gods-eye?layer=${GDP}/${INDICATOR}&place=${c.county.id}`);
  await mapReady(page);
  const layers = page.locator('.layers');
  await pickChange(page, layers, c.from);

  const label = `% change ${c.from}–${c.to} (computed)`;
  await expect(layers.locator('lx-map-legend')).toContainText(label);
  await expect.poll(() => param(page, 'values')).toBe('change');
  await expect.poll(() => param(page, 'from')).toBe(c.from);

  // The dossier shows the published value of the mapped indicator, and under it the value on the map.
  const dossier = page.getByRole('complementary', { name: 'Place details' });
  await expect(dossier.locator('.active-note')).toContainText(`${label}: ${c.change}`);
  await expect(dossier.locator('.active-note')).toContainText(`computed from`);

  await page.reload();
  await mapReady(page);
  await expect(page.locator('.layers lx-map-legend')).toContainText(label);
  await page.getByRole('button', { name: 'Show as table' }).click();
  const table = page.locator('lx-geo-value-table');
  await expect(table.locator('th').filter({ hasText: label })).toHaveCount(1);
  await table.getByPlaceholder('Filter by name').fill(c.county.name);
  await expect(table.locator('tr', { hasText: c.county.name }).first()).toContainText(c.change);
  expectInputs(await csvOf(page, table), c);
  // The parts this test reads; the dossier holds every dataset of the place (~48k elements, 9 s of axe): only its head
  // and the mapped dataset. The whole of God's Eye: a11y-axe.spec.ts (light) and dark-mode.spec.ts (dark).
  const dossierPart = (css: string) => dossier.locator(`lx-place-dossier > ${css}`);
  await audit(
    page,
    layers,
    table,
    dossierPart('header'),
    dossierPart('.actions'),
    dossierPart('section').filter({ has: page.locator('.active-note') }),
  );
});

test('a change map at municipality level loads only the two years it compares', async ({
  page,
}) => {
  const dataset = published.dataset('ro-water-network-uat');
  const { periods } = dataset;
  const [from, to] = [periods.at(-11)!, periods.at(-1)!];
  const loaded: { file: string; size: number }[] = [];
  page.on('response', async (response) => {
    if (response.url().includes(`/data/datasets/${dataset.id}/`)) {
      const file = new URL(response.url()).pathname.split('/').at(-1)!;
      loaded.push({ file, size: (await response.body()).length });
    }
  });
  await page.goto(
    `explore?dataset=${dataset.id}&indicator=water_network_km&level=lau&values=change&from=${from}`,
  );
  await mapReady(page);
  await expect(page.locator('lx-map-legend')).toContainText(`% change ${from}–${to} (computed)`);
  await expect
    .poll(() => loaded.map((l) => l.file).sort())
    .toEqual([`${from}.json`, `${to}.json`, 'observations.json']);
  // The published map of the same period loads the manifest and the shown year: the change adds one year's file.
  const size = (file: string) => loaded.find((l) => l.file === file)!.size;
  const total = loaded.reduce((s, l) => s + l.size, 0);
  const description = `${dataset.id} at lau, change ${from}–${to}: ${total} B (manifest ${size('observations.json')} B, ${to} ${size(`${to}.json`)} B, ${from} ${size(`${from}.json`)} B); published ${to}: ${total - size(`${from}.json`)} B`;
  test.info().annotations.push({ type: 'bytes', description });
  console.log(description);
});
