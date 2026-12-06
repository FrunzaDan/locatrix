import { expect, formatted, mapReady, param, published, test } from './fixtures';
import { audit } from './axe';
import type { Page } from '@playwright/test';

// Feature cards of tiled overlays and links to their features (wave 15, agent O), and an otime= year the overlay does
// not cover (said in a notice, not a silent fallback). Every expected value comes from the published data.

const FIRES = 'ro-firms-fire-detections';
const RIVERS = 'ro-rivers';
const card = (page: Page) => page.getByRole('complementary', { name: 'Map feature details' });
const panel = (page: Page) => page.locator('.layers');

test('a click on a point of a tiled layer opens its card with the source', async ({ page }) => {
  const fires = published.overlay(FIRES);
  expect(fires.tiles).toBeDefined();
  // The GeoJSON holds the latest year, the year the map shows by default; one point far from the others.
  const features = published.features(FIRES);
  const lonely = features.find(
    (f) =>
      features.filter((g) => {
        const [x, y] = f.geometry.coordinates as unknown as [number, number];
        const [gx, gy] = g.geometry.coordinates as unknown as [number, number];
        return Math.abs(gx - x) < 0.02 && Math.abs(gy - y) < 0.02;
      }).length === 1,
  )!;
  const [x, y] = lonely.geometry.coordinates as unknown as [number, number];
  const geojson: string[] = [];
  page.on(
    'request',
    (r) => r.url().endsWith(`/overlays/${FIRES}/features.geojson`) && geojson.push(r.url()),
  );

  await page.goto(`gods-eye?layer=none&overlays=${FIRES}&view=${x},${y},10`);
  await mapReady(page);
  const box = (await page.locator('canvas.maplibregl-canvas').boundingBox())!;
  // Tiles may arrive after the first click; clicking again is harmless.
  await expect
    .poll(async () => {
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
      return card(page).count();
    })
    .toBe(1);
  await expect(card(page).getByRole('heading', { level: 2 })).toHaveText(
    String(lonely.properties['name']),
  );
  await expect(card(page)).toContainText(String(lonely.properties['municipality']));
  await expect(card(page)).toContainText(published.attribution(fires.sourceIds[0]));
  await expect.poll(() => param(page, 'feature')).toBe(`${FIRES}/${lonely.id}`);
  // The card is built from the tile's properties: the layer's GeoJSON is never downloaded.
  expect(geojson).toEqual([]);
  await audit(page);
});

test('a feature= link to a tiled line opens its card once its tile is drawn', async ({ page }) => {
  const rivers = published.overlay(RIVERS);
  const river = published
    .features(RIVERS)
    .filter((f) => f.properties['kind'] === 'river' && f.geometry.type === 'LineString')
    .sort((a, b) => Number(b.properties['lengthKm']) - Number(a.properties['lengthKm']))[2];
  const line = river.geometry.coordinates as unknown as [number, number][];
  const [x, y] = line[Math.floor(line.length / 2)];

  await page.goto(
    `gods-eye?layer=none&overlays=${RIVERS}&feature=${RIVERS}/${river.id}&view=${x},${y},9`,
  );
  await mapReady(page);
  await expect(card(page)).toHaveCount(1);
  await expect(card(page).getByRole('heading', { level: 2 })).toHaveText(
    String(river.properties['name']),
  );
  await expect(card(page)).toContainText(
    `${formatted(Number(river.properties['lengthKm']), 1)} km`,
  );
  await expect(card(page)).toContainText(published.attribution(rivers.sourceIds[0]));
  expect(param(page, 'feature')).toBe(`${RIVERS}/${river.id}`);
});

test('an otime= year the overlay does not cover is said, and the latest is shown', async ({
  page,
}) => {
  const fires = published.overlay(FIRES);
  const [first, last] = fires.period.split('–');
  const before = String(Number(first) - 1);

  await page.goto(`gods-eye?layer=none&overlays=${FIRES}&otime=${FIRES}:${before},nothing:2020`);
  await mapReady(page);
  const notices = page.getByRole('status').filter({ hasText: 'has no year' });
  await expect(notices).toContainText(
    `${fires.title} has no year ${before} (it covers ${fires.period}); showing ${last}.`,
  );
  await expect(
    page.getByText('“nothing:2020” is not an overlay shown one year at a time'),
  ).toBeVisible();
  await expect(panel(page)).toContainText(`${last} of ${fires.period}`);
  await audit(page);
});
