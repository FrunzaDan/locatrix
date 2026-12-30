import type { Page } from '@playwright/test';
import { expect, mapReady, param, published, test } from './fixtures';

// From a count to the things it counted on the map, and back (ADR-0120). The build publishes a pair of count and layer
// only when the layer shows exactly what was counted.

const PHARMACIES = 'ro-osm-pharmacies/pharmacies';

const row = (key: string) => `[id="value-${key}"]`;
const card = (page: Page) => page.getByRole('complementary', { name: 'Map feature details' });

/** A figure's details, from its row on a place's page: the address opens the tab that holds it (ADR-0118). */
async function openDetails(page: Page, placeId: string, key: string) {
  await page.goto(`places/${placeId}#value-${key}`);
  const target = page.locator(row(key));
  await expect(target).toBeInViewport({ timeout: 20_000 });
  await target.getByTestId('value-details').click();
  return page.getByRole('dialog');
}

/** A pharmacy of a town with a few of them, so its record is in the list without "show all". */
function pharmacyOfASmallTown() {
  const features = published.features('ro-osm-pharmacies-points');
  const inPlace = (uat: unknown) => features.filter((f) => f.properties['uat'] === uat).length;
  return features.find((f) => f.properties['uat'] && inPlace(f.properties['uat']) === 3)!;
}

test('a count opens its things on the map, framed on the place', async ({ page }) => {
  const pharmacy = pharmacyOfASmallTown();
  const uat = String(pharmacy.properties['uat']);
  const dialog = await openDetails(page, uat, PHARMACIES);
  await expect(dialog.getByTestId('items-map')).toHaveCount(3);
  await dialog.getByTestId('value-details-things-on-map').click();
  await expect(page).toHaveURL(/\/gods-eye\?/);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await mapReady(page);
  expect(param(page, 'overlays')).toBe('ro-osm-pharmacies-points');
  expect(param(page, 'place')).toBe(uat);
});

test('one record opens its point on the map, and the point leads back to the count', async ({
  page,
}) => {
  const pharmacy = pharmacyOfASmallTown();
  const uat = String(pharmacy.properties['uat']);
  const dialog = await openDetails(page, uat, PHARMACIES);
  // The id is "node/123": the address has its slash encoded.
  const number = pharmacy.id.split('/').at(-1);
  await dialog.locator(`[data-testid="items-map"][href*="${number}"]`).click();
  await mapReady(page);
  await expect(card(page).getByRole('heading', { level: 2 })).toHaveText(
    String(pharmacy.properties['name']),
  );
  const back = card(page).getByTestId('counted-in');
  await expect(back).toContainText('Pharmacies');
  await back.click();
  await expect(page).toHaveURL(new RegExp(`/places/${uat}\\?.*#value-${PHARMACIES}$`));
  await expect(page.locator(row(PHARMACIES))).toBeInViewport();
});

test('schools without a position are said to be missing from the map', async ({ page }) => {
  const { id } = published.entity('nuts3', 'Giurgiu');
  const dialog = await openDetails(page, id, 'ro-school-network/education_units');
  await expect(dialog.getByTestId('value-details-things-on-map')).toBeVisible();
  await expect(dialog.getByTestId('value-details-things-partial')).toContainText('not on the map');
  await expect(dialog.getByTestId('items-map')).toHaveCount(0);
});
