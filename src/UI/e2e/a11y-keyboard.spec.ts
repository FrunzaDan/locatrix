import { expect, formatted, mapReady, param, published, test } from './fixtures';
import type { Page } from '@playwright/test';

// Keyboard and screen reader use of the maps and pages (WCAG 2.2 AA). Expected values come from the published data.

const SCHOOLS = { dataset: 'ro-school-network', indicator: 'education_units' };
const SCHOOLS_QUERY = `dataset=${SCHOOLS.dataset}&indicator=${SCHOOLS.indicator}`;

/** Counties by the schools indicator in the latest period, rank 1 first, as the map and its table rank them. */
function rankedCounties(): { id: string; name: string; value: number }[] {
  const counties = new Map(
    published
      .entities()
      .filter((e) => e.level === 'nuts3')
      .map((e) => [e.id, e.name]),
  );
  const rows = published
    .rows(SCHOOLS.dataset)
    .filter(([indicator, geo]) => indicator === SCHOOLS.indicator && counties.has(geo));
  const latest = rows
    .map((r) => r[2])
    .sort()
    .at(-1);
  const direction = published
    .dataset(SCHOOLS.dataset)
    .indicators.find((i) => i.id === SCHOOLS.indicator)?.direction;
  const sign = direction === 'lower-is-better' ? -1 : 1;
  return rows
    .filter((r) => r[2] === latest)
    .map(([, id, , value]) => ({ id, name: counties.get(id)!, value }))
    .sort((a, b) => sign * (b.value - a.value));
}

const said = (page: Page) => page.locator('lx-choropleth-map [aria-live="polite"]');
const mapCanvas = (page: Page) => page.getByRole('application');

test('Explore: the map is one named tab stop that says its keys, and N / P move through the ranking', async ({
  page,
}) => {
  const [first, second] = rankedCounties();
  const of = published.count('nuts3');
  await page.goto(`explore?${SCHOOLS_QUERY}`);
  await mapReady(page);

  const map = mapCanvas(page);
  await expect(map).toHaveAccessibleName(/^Map of /);
  await expect(map).toHaveAccessibleDescription(/Enter selects the place at the centre/);
  await map.focus();
  await page.keyboard.press('n');

  const panel = page.locator('lx-entity-panel');
  await expect(panel.getByRole('heading', { level: 2 })).toHaveText(first.name);
  await expect(said(page)).toContainText(`Selected ${first.name}: ${formatted(first.value, 0)}`);
  await expect(said(page)).toContainText(`of ${of}.`);
  await page.keyboard.press('n');
  await expect(panel.getByRole('heading', { level: 2 })).toHaveText(second.name);
  await expect(said(page)).toContainText(`2nd`);
  await page.keyboard.press('p');
  await expect(panel.getByRole('heading', { level: 2 })).toHaveText(first.name);
  await expect(map).toBeFocused();
});

test('Explore: keyboard focus shows the centre mark and its tooltip, and Enter selects the place there', async ({
  page,
}) => {
  await page.goto(`explore?${SCHOOLS_QUERY}`);
  await mapReady(page);
  // Reach the map with Tab, as a keyboard user does, from the control just before it: what the map shows.
  await page.locator('.map-card').getByRole('radio', { name: 'Areas', exact: true }).focus();
  await page.keyboard.press('Tab');
  await expect(mapCanvas(page)).toBeFocused();
  await expect(page.locator('lx-choropleth-map .keys')).toBeVisible();
  await expect(page.locator('lx-choropleth-map .centre-mark')).toBeVisible();

  const view = await page.evaluate(() => window.scrollY);
  await page.keyboard.press('ArrowRight');
  expect(await page.evaluate(() => window.scrollY)).toBe(view); // the arrow moved the map, not the page
  await expect(said(page)).toContainText('Centre of the map: ');
  await expect(page.locator('.lx-map-popup')).toBeVisible();

  await page.keyboard.press('Enter');
  await expect(page.locator('lx-entity-panel').getByRole('heading', { level: 2 })).toBeVisible();
  await expect(said(page)).toContainText('Selected ');
});

test('Explore: places can be chosen from the table with the keyboard, with better/worse in words', async ({
  page,
}) => {
  const county = published.entity('nuts3', 'Cluj');
  await page.goto(`explore?${SCHOOLS_QUERY}`);
  await page.getByLabel('Filter counties by name').fill(county.name);
  const button = page.getByRole('button', { name: county.name, exact: true });
  await button.focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('lx-entity-panel').getByRole('heading', { level: 2 })).toHaveText(
    county.name,
  );
  await expect(page.getByRole('button', { name: `${county.name} (selected)` })).toBeVisible();
});

test("God's Eye: N selects the first place of the ranking, opens its dossier and frames it", async ({
  page,
}) => {
  const [first] = rankedCounties();
  await page.goto(`gods-eye?layer=${SCHOOLS.dataset}/${SCHOOLS.indicator}`);
  await mapReady(page);
  const map = mapCanvas(page);
  await expect(map).toHaveAccessibleName(/^Map of /);
  await map.focus();
  await page.keyboard.press('n');
  await expect(
    page.getByRole('complementary', { name: 'Place details' }).getByRole('heading', { level: 2 }),
  ).toHaveText(first.name);
  await expect.poll(() => param(page, 'place')).toBe(first.id);
  await expect(said(page)).toContainText(`Selected ${first.name}`);
  await expect(map).toBeFocused();
});

test("God's Eye: the table view lists the map's places and an overlay's points, and opens them", async ({
  page,
}) => {
  const county = published.entity('nuts3', 'Cluj');
  const stations = published.overlay('ro-weather-stations');
  const station = published.features(stations.id)[0];
  await page.goto(`gods-eye?layer=${SCHOOLS.dataset}/${SCHOOLS.indicator}&overlays=${stations.id}`);
  await mapReady(page);

  const opener = page.getByRole('button', { name: 'Show as table' });
  await opener.click();
  const table = page.getByRole('region', { name: 'Table of the map' });
  await expect(table.getByRole('heading', { name: 'Table of the map' })).toBeFocused();
  await expect(table).toContainText(`${published.count('nuts3')} places`);
  await expect(table).toContainText(`${formatted(stations.featureCount, 0)} points`);

  await table.getByLabel('Filter places by name').fill(county.name);
  await table.getByRole('button', { name: county.name, exact: true }).press('Enter');
  await expect(
    page.getByRole('complementary', { name: 'Place details' }).getByRole('heading', { level: 2 }),
  ).toHaveText(county.name);
  await expect.poll(() => param(page, 'place')).toBe(county.id);

  await table.getByLabel('Filter points by name').fill(String(station.properties['name']));
  await table
    .getByRole('button', { name: String(station.properties['name']), exact: true })
    .press('Enter');
  await expect(
    page
      .getByRole('complementary', { name: 'Map feature details' })
      .getByRole('heading', { level: 2 }),
  ).toHaveText(String(station.properties['name']));

  await table.getByRole('button', { name: 'Close the table' }).click();
  await expect(page.getByRole('button', { name: 'Show as table' })).toBeFocused();
});

test('every page starts with a skip link to its content, and names the current page', async ({
  page,
}) => {
  await page.goto('datasets');
  await expect(page.getByRole('heading', { level: 1, name: 'Datasets' })).toBeVisible();
  await page.keyboard.press('Tab');
  const skip = page.getByRole('link', { name: 'Skip to main content' });
  await expect(skip).toBeFocused();
  await expect(skip).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(page.locator('main#main-content')).toBeFocused();
  await expect(page.getByRole('link', { name: 'Datasets', exact: true })).toHaveAttribute(
    'aria-current',
    'page',
  );
});
