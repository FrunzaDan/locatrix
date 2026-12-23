import type { Page } from '@playwright/test';
import { audit } from './axe';
import { expect, param, published, test } from './fixtures';

// The Compare page's maps: one per place, side by side, loaded only when the section comes into view, the same
// indicator and period on all, and the choice kept in the link.

/** Two places of the coarsest level below the country that has boundaries, from the published data. */
function twoPlaces(): { id: string; name: string }[] {
  const country = published.catalog().countries[0];
  const entities = published.entities();
  const root = entities.find((e) => e.level === 'country')!.id;
  const level = country.levels.find((l) => l.hasBoundaries && l.id !== 'country')!.id;
  const places = entities.filter((e) => e.level === level && e.id !== root).slice(0, 2);
  expect(places).toHaveLength(2);
  return places;
}

const cards = (page: Page) => page.locator('[data-map-place]');
const canvases = (page: Page) => page.locator('[data-map-place] canvas.maplibregl-canvas');

async function openMaps(page: Page, query = ''): Promise<{ id: string; name: string }[]> {
  const places = twoPlaces();
  await page.goto(`compare?places=${places.map((p) => p.id).join(',')}${query}`);
  const room = page.getByTestId('compare-maps-room');
  await expect(room.or(cards(page).first())).toBeAttached();
  await page
    .getByRole('heading', { name: 'On the map', exact: true })
    .evaluate((el) => el.scrollIntoView({ block: 'start' }));
  await expect(canvases(page)).toHaveCount(2);
  return places;
}

test('one map per place, moving together, with one legend', async ({ page }) => {
  const places = await openMaps(page);
  for (const [i, place] of places.entries()) {
    await expect(cards(page).nth(i)).toHaveAttribute('data-map-place', place.id);
    await expect(cards(page).nth(i)).toContainText(place.name);
  }
  const together = page.getByRole('switch', { name: 'Move together' });
  await expect(together).toBeChecked();
  await expect(page.locator('lx-compare-maps lx-map-legend')).toHaveCount(1);
  await together.click();
  await expect(together).not.toBeChecked();
  await audit(page);
});

test('a link names what the maps show; what they cannot show is said', async ({ page }) => {
  await openMaps(page, '&map=no-such-dataset/x');
  await expect(page.locator('lx-compare-maps lx-link-notice')).toContainText('no-such-dataset/x');
  expect(param(page, 'places')).not.toBeNull();
});

test('on a phone the maps stand one under the other', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await openMaps(page);
  const [first, second] = [
    await cards(page).nth(0).boundingBox(),
    await cards(page).nth(1).boundingBox(),
  ];
  expect(second!.y).toBeGreaterThanOrEqual(first!.y + first!.height);
  expect(second!.x).toBe(first!.x);
});
