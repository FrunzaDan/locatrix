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

test('opens on counties without municipality boundaries; the search zooms to a municipality, ranked among all', async ({
  page,
}) => {
  const uat = published.entity('lau', 'Municipiul Cluj-Napoca');
  const units = published.value('ro-school-network', 'education_units', uat.id, '2025-2026');
  const requests = lauRequests(page);

  await page.goto(`gods-eye?layer=${SCHOOLS}`);
  await mapReady(page);
  await expect(panel(page).locator('lx-map-legend')).toContainText('by county');
  await expect(panel(page)).toContainText('Zoom in to see each municipality (UAT).');
  expect(requests).toEqual([]);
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
