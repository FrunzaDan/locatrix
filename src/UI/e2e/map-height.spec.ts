import { expect, mapReady, published, test } from './fixtures';

// The shared map asks for at least 360 px; in a shorter box it must take the box's height, not cover what is under it.

test('the period player of a place is under its map on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`places/${published.entity('nuts3', 'Cluj').id}`);
  const player = page.locator('lx-place-overview-map lx-period-player');
  await player.waitFor();
  const map = (await page.locator('lx-place-overview-map lx-choropleth-map').boundingBox())!;
  const box = (await player.boundingBox())!;
  expect(map.y + map.height).toBeLessThanOrEqual(box.y + 1);
});

test('a small embedded map keeps its credits in sight', async ({ page }) => {
  await page.setViewportSize({ width: 480, height: 360 });
  await page.goto('embed/map?dataset=ro-gdp-nuts3&indicator=gdp_per_inhabitant&level=nuts3');
  await mapReady(page);
  const credits = page.locator('.credits');
  for (const [width, height] of [
    [480, 360],
    [390, 520],
  ]) {
    await page.setViewportSize({ width, height });
    await expect(async () => {
      const map = (await page.locator('lx-choropleth-map').boundingBox())!;
      const box = (await credits.boundingBox())!;
      expect(map.y + map.height).toBeLessThanOrEqual(box.y + 1);
      // The legend under the map leaves room for the map's buttons.
      const legend = (await page.locator('lx-choropleth-map lx-map-legend').boundingBox())!;
      const buttons = (await page.locator('.maplibregl-ctrl-top-right').boundingBox())!;
      expect(buttons.y + buttons.height).toBeLessThanOrEqual(legend.y + 1);
    }, `at ${width} × ${height}`).toPass({ timeout: 10_000 });
    // Clickable: nothing lies over the link back to the site.
    await credits.locator('.view-link').click({ trial: true });
  }
});
