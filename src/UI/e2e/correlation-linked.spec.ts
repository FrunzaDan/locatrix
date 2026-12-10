import { audit } from './axe';
import { expect, published, test } from './fixtures';

// Pick out places on the 2D correlation chart (idea 5, ADR-0080 amendment): quick selections and a box drawn on the
// chart pick out places, named as links with their medians; a map shows them. Off for sensitive data.

const GDP = 'ro-gdp-nuts3/gdp_per_inhabitant';
const UNEMPLOYMENT = 'ro-registered-unemployment/unemployment_rate';
const HUNGARIAN = 'ro-census-2021-ethnicity/ethnicity_hungarian';

/** Values of an indicator key at county level in its latest period there, by place id. */
function latestValues(key: string): { period: string; values: Map<string, number> } {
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
  return {
    period,
    values: new Map(rows.filter((r) => r[2] === period).map((r) => [r[1], r[3]] as const)),
  };
}

test('picks out the highest fifth, then every county by a box, and shows them on a map', async ({
  page,
}) => {
  const x = latestValues(GDP);
  const y = latestValues(UNEMPLOYMENT);
  const both = [...x.values.keys()].filter((id) => y.values.has(id));
  const top = [...both].sort((a, b) => x.values.get(b)! - x.values.get(a)!);
  const fifth = Math.ceil(both.length / 5);
  const name = (id: string) => published.entities().find((e) => e.id === id)!.name;

  await page.goto(
    `analytics?tab=correlation&x=${GDP}&xperiod=${x.period}&y=${UNEMPLOYMENT}&yperiod=${y.period}&level=nuts3`,
  );
  await expect(page.getByText('Pearson r', { exact: true })).toBeVisible();
  const section = page.getByRole('region', { name: 'Pick out places' });
  await expect(section.locator('p.status')).toHaveText('No place picked out.');

  await section.getByRole('button', { name: 'Highest fifth on X' }).click();
  await expect(section.locator('p.status')).toHaveText(
    `${fifth} of ${both.length} counties picked out.`,
  );
  await expect(section.locator('.names').getByRole('link', { name: name(top[0]) })).toBeVisible();
  await expect(section.locator('.medians tbody tr')).toHaveCount(2);

  // A box over the whole chart picks out every county on it.
  await section.getByRole('button', { name: 'Draw a box' }).click();
  await expect(section.getByRole('button', { name: 'Draw a box' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  const layer = page.locator('lx-correlation-chart-2d .box-layer');
  // In the middle of the window, clear of the sticky top bar.
  await layer.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  const box = (await layer.boundingBox())!;
  await page.mouse.move(box.x + 2, box.y + 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 4 });
  await page.mouse.move(box.x + box.width - 2, box.y + box.height - 2, { steps: 4 });
  await page.mouse.up();
  await expect(section.locator('p.status')).toHaveText(
    `${both.length} of ${both.length} counties picked out.`,
  );
  await page.keyboard.press('Escape');
  await expect(layer).toHaveCount(0);

  await section.getByText('Show them on a map').click();
  await expect(section.locator('lx-choropleth-map canvas')).toBeVisible();
  await audit(page, section);

  await section.getByRole('button', { name: 'Clear' }).click();
  await expect(section.locator('p.status')).toHaveText('No place picked out.');

  // A click on a county in the middle of the map picks it out; the chart follows.
  const map = section.locator('lx-choropleth-map canvas.maplibregl-canvas');
  await map.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await page.waitForTimeout(1_000);
  await map.click();
  await expect(section.locator('p.status')).toHaveText(`1 of ${both.length} counties picked out.`);
});

test('is off for sensitive data', async ({ page }) => {
  const x = latestValues(GDP);
  await page.goto(
    `analytics?tab=correlation&x=${GDP}&xperiod=${x.period}&y=${HUNGARIAN}&yperiod=2021&level=nuts3`,
  );
  await expect(page.getByText('Pearson r', { exact: true })).toBeVisible();
  await expect(page.getByText('Picking out places is off for sensitive data')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Pick out places' })).toHaveCount(0);
});
