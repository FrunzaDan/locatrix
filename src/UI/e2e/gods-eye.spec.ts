import { expect, formatted, mapReady, param, published, test, zoomOf } from './fixtures';
import type { Page } from '@playwright/test';

// God's Eye: county → municipality switch, search, dossier, URL state (Documentation/Research/05-gods-eye.md).

const SCHOOLS = 'ro-school-network/education_units';
const lauRequests = (page: Page) => {
  const urls: string[] = [];
  page.on('request', (r) => r.url().includes('boundaries-lau') && urls.push(r.url()));
  return urls;
};

async function search(page: Page, text: string, option: RegExp): Promise<void> {
  await page.getByRole('combobox', { name: 'Find a place' }).fill(text);
  await page.getByRole('option', { name: option }).first().click();
}

const panel = (page: Page) => page.locator('.layers');
const dossier = (page: Page) => page.getByRole('complementary', { name: 'Place details' });

test('opens on counties and does not download municipality boundaries when zoomed out', async ({
  page,
}) => {
  const requests = lauRequests(page);
  await page.goto(`gods-eye?layer=${SCHOOLS}`);
  await mapReady(page);
  await expect(panel(page).locator('lx-map-legend')).toContainText('by county');
  await expect(panel(page)).toContainText('Zoom in to see each municipality (UAT).');
  await expect.poll(() => param(page, 'layer')).toBe(SCHOOLS);
  expect(requests).toEqual([]);
});

test('finds a municipality, zooms to it and shows its dossier ranked among all municipalities', async ({
  page,
}) => {
  const uat = published.entity('lau', 'Municipiul Cluj-Napoca');
  const units = published.value('ro-school-network', 'education_units', uat.id, '2025-2026');
  const requests = lauRequests(page);

  await page.goto(`gods-eye?layer=${SCHOOLS}`);
  await mapReady(page);
  await search(page, 'cluj-nap', /Cluj-Napoca/);

  await expect(dossier(page).getByRole('heading', { level: 2 })).toHaveText(uat.name);
  await expect(dossier(page)).toContainText('Municipiu · urban · County Cluj');
  await expect(dossier(page)).toContainText(`${formatted(units, 0)} units`);
  await expect(dossier(page)).toContainText(`of ${formatted(published.count('lau'), 0)}`);
  await expect.poll(() => param(page, 'place')).toBe(uat.id);
  await expect.poll(() => zoomOf(page)).toBeGreaterThanOrEqual(8);
  await expect(panel(page).locator('lx-map-legend')).toContainText('by municipality (UAT)');
  // Framed with the published bounds and drawn from the tiles, never from the municipality GeoJSON.
  await expect.poll(() => requests.filter((u) => u.endsWith('.pmtiles')).length).toBeGreaterThan(0);
  expect(requests.filter((u) => u.endsWith('.geojson'))).toEqual([]);
});

test('opens the county of a municipality from its dossier', async ({ page }) => {
  const uat = published.entity('lau', 'Municipiul Cluj-Napoca');
  const county = published.entity('nuts3', 'Cluj');
  await page.goto(`gods-eye?place=${uat.id}`);
  await dossier(page)
    .getByRole('button', { name: `Open ${county.name}` })
    .click();
  await expect(dossier(page).getByRole('heading', { level: 2 })).toHaveText(county.name);
  await expect(dossier(page)).toContainText(`of ${published.count('nuts3')}`);
  await expect.poll(() => param(page, 'place')).toBe(county.id);
});

test('keeps the county fill for a dataset that has no municipality values', async ({ page }) => {
  await page.goto('gods-eye?layer=ro-gdp-nuts3/gdp_per_inhabitant&view=23.6,46.77,9.5');
  await mapReady(page);
  await expect(panel(page)).toContainText('This dataset is published by county only.');
  await expect(panel(page).locator('lx-map-legend')).toContainText('by county');
});

test('shows a derived indicator with its formula and the published value', async ({ page }) => {
  const ratio = published.dataset('ro-education-per-capita').indicators[0];
  const [, geoId, period, value] = published
    .rows('ro-education-per-capita')
    .filter(([indicator, geo]) => indicator === ratio.id && geo.startsWith('RO_'))
    .reduce((top, row) => (row[3] > top[3] ? row : top));
  await page.goto(
    `gods-eye?layer=ro-education-per-capita/${ratio.id}&period=${period}&place=${geoId}`,
  );
  // The rank "highest of N" needs the ratio's values for every municipality (a large yearly file, parsed and ranked)
  // besides the place file, so under load it takes 6-12 s alone; the rest of the test then reads the same page.
  await expect(dossier(page)).toContainText(`highest of ${formatted(published.count('lau'), 0)}`, {
    timeout: 40_000,
  });
  const row = dossier(page).locator('li.active');
  await expect(row).toContainText(formatted(value, ratio.decimals));
  await expect(row).toContainText(`computed by Locatrix: ${ratio.formula}`);
});

test('maps an indicator from the dossier and restores the whole state from the URL', async ({
  page,
}) => {
  const county = published.entity('nuts3', 'Alba');
  await page.goto(`gods-eye?place=${county.id}`);
  await dossier(page)
    .getByRole('button', { name: 'Show Registered unemployment rate on the map' })
    .click();
  await expect
    .poll(() => param(page, 'layer'))
    .toBe('ro-registered-unemployment/unemployment_rate');

  const view = '23.5899,46.7697,9.5';
  await page.goto(`gods-eye?layer=none&basemap=light&opacity=0.5&borders=0&view=${view}`);
  await mapReady(page);
  await expect(page.locator('lx-map-legend')).toHaveCount(0);
  await expect.poll(() => param(page, 'basemap')).toBe('light');
  expect(param(page, 'view')).toBe(view);
  expect(param(page, 'borders')).toBe('0');
});

test('shows the name of the area under the cursor', async ({ page }) => {
  await page.goto(`gods-eye?layer=${SCHOOLS}`);
  await mapReady(page);
  const box = (await page.locator('canvas.maplibregl-canvas').boundingBox())!;
  // Hover the map where no panel covers it: between the layer panel and the view summary (each when shown).
  const panelBox = await page.locator('.layers').boundingBox();
  const summaryBox = await page.locator('#view-summary').boundingBox();
  const left = panelBox ? panelBox.x + panelBox.width : box.x;
  const right = summaryBox ? summaryBox.x : box.x + box.width;
  await expect
    .poll(async () => {
      await page.mouse.move((left + right) / 2, box.y + box.height * 0.5);
      return page.locator('.lx-map-popup').count();
    })
    .toBeGreaterThan(0);
  await expect(page.locator('.lx-map-popup')).toContainText('units');
});

test('quick N then P ends on the previous place: the late echo of its own link does not undo P', async ({
  page,
}) => {
  // A layer published by county only: framing a small county does not switch the map to municipalities.
  await page.goto('gods-eye?layer=ro-gdp-nuts3/gdp_per_inhabitant');
  await mapReady(page);
  const map = page.getByRole('application');
  const heading = dossier(page).getByRole('heading', { level: 2 });
  await map.focus();
  await page.keyboard.press('n');
  await expect(heading).not.toBeEmpty();
  const first = (await heading.textContent())!.trim();
  await expect.poll(() => param(page, 'place')).not.toBeNull();
  const firstId = param(page, 'place');

  // N, then P as soon as the second place shows: before the router hands back the link N wrote.
  await page.keyboard.press('n');
  await expect(heading).not.toHaveText(first);
  await page.keyboard.press('p');
  await expect(heading).toHaveText(first);
  await expect.poll(() => param(page, 'place')).toBe(firstId);
  // Nothing comes back later to undo it.
  await page.waitForTimeout(500);
  await expect(heading).toHaveText(first);
  expect(param(page, 'place')).toBe(firstId);
  await expect(map).toBeFocused();
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('shows the dossier of a deep-linked county', async ({ page }) => {
    const county = published.entity('nuts3', 'Alba');
    await page.goto(`gods-eye?place=${county.id}`);
    await expect(dossier(page).getByRole('heading', { level: 2 })).toHaveText(county.name);
  });
});

test.describe('with network access (E2E_NETWORK=1)', () => {
  test.skip(process.env['E2E_NETWORK'] !== '1', 'needs the public basemap');

  test('loads the configured basemap style and its tiles', async ({ page }) => {
    const style = page.waitForResponse((r) => r.url().includes('/styles/') && r.ok());
    const tile = page.waitForResponse((r) => /\.(pbf|mvt)(\?|$)/.test(r.url()) && r.ok());
    await page.goto('gods-eye');
    await mapReady(page);
    await Promise.all([style, tile]);
  });
});

test('the fill starts at 20 % opacity on a 10–100 % slider; a link’s own opacity is kept (UX wave)', async ({
  page,
}) => {
  // The slider comes with a fill; God's Eye opens with none (owner, 2026-12-16).
  await page.goto(`gods-eye?layer=${SCHOOLS}`);
  await mapReady(page);
  const slider = page.locator('#gods-eye-opacity');
  await expect(slider).toHaveValue('0.2');
  expect(await slider.evaluate((input) => (input as HTMLInputElement).min)).toBe('0.1');
  expect(param(page, 'opacity')).toBeNull();
  await page.goto(`gods-eye?layer=${SCHOOLS}&opacity=0.4`);
  await mapReady(page);
  await expect(slider).toHaveValue('0.4');
  await expect.poll(() => param(page, 'opacity')).toBe('0.4');
});
