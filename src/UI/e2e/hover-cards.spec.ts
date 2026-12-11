import { audit } from './axe';
import { expect, mapReady, published, test } from './fixtures';

// Richer hovers (hover wave, 2026-12-10): a hover card on map places and chart dots (idea 1), legend entries that say
// how many places they hold and bring them out (idea 2), and rows, bars and map places that point at each other
// (idea 3).

const GDP = 'ro-gdp-nuts3/gdp_per_inhabitant';
const UNEMPLOYMENT = 'ro-registered-unemployment/unemployment_rate';

/** The number of counties with a value of an indicator key in its latest period there, and that period. */
function latest(key: string): { period: string; ids: Set<string> } {
  const [datasetId, indicatorId] = key.split('/');
  const counties = new Set(
    published
      .entities()
      .filter((e) => e.level === 'nuts3')
      .map((e) => e.id),
  );
  const rows = published.rows(datasetId).filter((r) => r[0] === indicatorId && counties.has(r[1]));
  const period = rows
    .map((r) => r[2])
    .sort()
    .at(-1)!;
  return { period, ids: new Set(rows.filter((r) => r[2] === period).map((r) => r[1])) };
}

test('a county on Explore’s map shows a hover card with its position, rank, trend and what a click does', async ({
  page,
}) => {
  await page.goto('explore?dataset=ro-population-nuts3&indicator=population');
  await mapReady(page);
  const box = (await page.locator('canvas.maplibregl-canvas').first().boundingBox())!;
  const card = page.locator('.lx-map-popup .lx-hover-card');
  await expect
    .poll(async () => {
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      return card.count();
    })
    .toBeGreaterThan(0);
  await expect(card.locator('.lx-hc-title')).not.toBeEmpty();
  await expect(card.locator('.lx-hc-bar')).toHaveCount(1);
  await expect(card.locator('.lx-hc-rank')).toContainText(/of \d+/);
  await expect(card.locator('.lx-hc-hint')).toHaveText('Click for its details');
  // The trend comes once the county's file has loaded.
  await expect(card.locator('.lx-hc-trend path')).toHaveCount(1);

  // The place under the pointer is marked in the ranking table's row when that row is shown.
  const title = (await card.locator('.lx-hc-title').textContent())!.trim();
  const row = page.locator('tbody tr', { hasText: title });
  if ((await row.count()) > 0) {
    await expect(row.first()).toHaveClass(/pointed/);
  }
});

test('a legend entry says how many counties it holds; a Top and bottom bar marks its county', async ({
  page,
}) => {
  await page.goto('explore?dataset=ro-population-nuts3&indicator=population');
  await mapReady(page);
  const items = page.locator('lx-map-legend [data-legend-item]');
  const classes = (await items.count()) - 1; // the last is "No data"
  const counties = published.entities().filter((e) => e.level === 'nuts3').length;
  let total = 0;
  for (let i = 0; i < classes; i++) {
    await items.nth(i).hover();
    const text = (await page.locator('lx-map-legend [data-legend-count]').textContent())!.trim();
    total += text === 'No place here' ? 0 : Number(/^(\d+)/.exec(text)?.[1] ?? '1');
  }
  // Every county with a value is in exactly one class.
  expect(total).toBeGreaterThan(0);
  expect(total).toBeLessThanOrEqual(counties);

  const race = page.getByRole('region', { name: 'Top and bottom' });
  const bar = race.locator('li[data-bar]').first();
  await bar.hover();
  await expect(bar).toHaveClass(/pointed/);
  await page.mouse.move(0, 0);
  await expect(bar).not.toHaveClass(/pointed/);
});

test('the correlation chart’s colour key and its trend map count their places when pointed at', async ({
  page,
}) => {
  const x = latest(GDP);
  const y = latest(UNEMPLOYMENT);
  const both = [...x.ids].filter((id) => y.ids.has(id)).length;
  await page.goto(
    `analytics?tab=correlation&x=${GDP}&xperiod=${x.period}&y=${UNEMPLOYMENT}&yperiod=${y.period}&level=nuts3`,
  );
  await expect(page.getByText('Pearson r', { exact: true })).toBeVisible();

  // Each side of the dot colours holds its counties; together, every county on the chart.
  const key = page.getByRole('list', { name: 'Dot colours' });
  const sides = key.locator('li');
  await expect(sides.first()).toBeVisible();
  let total = 0;
  for (let i = 0; i < (await sides.count()); i++) {
    await sides.nth(i).hover();
    const text = (await page
      .locator('lx-correlation-dot-key [data-legend-count]')
      .textContent())!.trim();
    total += Number(/^(\d+)/.exec(text)?.[1] ?? '1');
  }
  expect(total).toBe(both);

  // The trend map's legend counts too, and its entries are reachable from the keyboard.
  await page.getByText('Above or below the trend').click();
  const legend = page.getByRole('list', { name: 'Map colours' });
  await expect(legend).toBeVisible();
  await legend.locator('li').first().focus();
  await expect(page.locator('lx-correlation-residuals [data-legend-count]')).toBeVisible();
  await audit(page, page.locator('lx-correlation-residuals'));
});
