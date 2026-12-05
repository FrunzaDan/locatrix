import { expect, formatted, mapReady, param, published, test } from './fixtures';
import { audit } from './axe';
import type { Page } from '@playwright/test';

// Line overlays (ADR-0045): ANAR's rivers drawn from vector tiles, hovered, clicked and in the legend. Every expected
// value comes from the published data.

const panel = (page: Page) => page.locator('.layers');
const card = (page: Page) => page.getByRole('complementary', { name: 'Map feature details' });

type Position = [number, number];

function lines(geometry: { type: string; coordinates: unknown }): Position[][] {
  return geometry.type === 'MultiLineString'
    ? (geometry.coordinates as Position[][])
    : [geometry.coordinates as Position[]];
}

/** The rivers of a published feature list that pass within `degrees` of a point (at one of their vertices). */
function riversNear(
  features: {
    properties: Record<string, string | number | null>;
    geometry: { type: string; coordinates: unknown };
  }[],
  point: Position,
  degrees: number,
): string[] {
  return features
    .filter((f) =>
      lines(f.geometry).some((line) =>
        line.some(([x, y]) => Math.abs(x - point[0]) < degrees && Math.abs(y - point[1]) < degrees),
      ),
    )
    .map((f) => String(f.properties['name']));
}

test('draws rivers from tiles, names a river on hover and opens its card on click', async ({
  page,
}) => {
  const rivers = published.overlay('ro-rivers');
  expect(rivers.tiles).toBeDefined();
  const features = published.features(rivers.id);
  // The longest river that is not the Danube (on the border, half of it off the map's land): a vertex in the
  // middle of its published line, which the tiles (finer than the GeoJSON) pass within a few metres of.
  const river = features
    .filter((f) => f.properties['kind'] === 'river' && f.geometry.type === 'LineString')
    .sort((a, b) => Number(b.properties['lengthKm']) - Number(a.properties['lengthKm']))[0];
  const line = lines(river.geometry)[0];
  const point = line[Math.floor(line.length / 2)];
  // Another river can touch that spot (a confluence); either name is right for the pixel under the pointer.
  const names = riversNear(features, point, 0.002);
  expect(names).toContain(String(river.properties['name']));

  const tileResponses: number[] = [];
  const files: string[] = [];
  page.on('response', (r) => {
    if (r.url().endsWith(rivers.tiles!.path)) {
      tileResponses.push(r.status());
    }
    if (r.url().endsWith(rivers.path)) {
      files.push(r.url());
    }
  });

  await page.goto(`gods-eye?layer=none&overlays=${rivers.id}&view=${point.join(',')},12`);
  await mapReady(page);
  await expect(panel(page)).toContainText(`${formatted(rivers.featureCount, 0)} lines`);

  // The legend draws each kind as a short line.
  const legend = panel(page).getByRole('list', { name: `${rivers.title} legend` });
  await expect(legend).toContainText('River or stream');
  await expect(legend.locator('.swatch.line')).toHaveCount(3);

  const box = (await page.locator('canvas.maplibregl-canvas').boundingBox())!;
  const centre = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  const popup = page.locator('.lx-map-popup');
  let nudge = 0;
  // Tiles may arrive after the first hover; each try moves by a pixel so the browser sends a mousemove.
  await expect
    .poll(async () => {
      nudge = 1 - nudge;
      await page.mouse.move(centre.x + nudge, centre.y);
      return (await popup.count()) > 0 ? ((await popup.first().textContent()) ?? '') : '';
    })
    .toMatch(new RegExp(names.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')));

  await expect
    .poll(async () => {
      await page.mouse.click(centre.x, centre.y);
      return card(page).count();
    })
    .toBe(1);
  const heading = (await card(page).getByRole('heading', { level: 2 }).textContent())?.trim();
  expect(names).toContain(heading);
  const clicked = features.find(
    (f) => f.properties['name'] === heading && names.includes(heading!),
  )!;
  await expect(card(page)).toContainText(
    `${formatted(Number(clicked.properties['lengthKm']), 1)} km`,
  );
  await expect(card(page)).toContainText(String(clicked.properties['code']));
  await expect(card(page)).toContainText(published.attribution(rivers.sourceIds[0]));
  await expect.poll(() => param(page, 'feature')).toBe(`${rivers.id}/${clicked.id}`);

  // Read by HTTP range requests; the simplified GeoJSON is only a download.
  expect(tileResponses.length).toBeGreaterThan(0);
  expect(tileResponses.every((s) => s === 206)).toBe(true);
  expect(files).toEqual([]);

  await audit(page);
});

test('selects the river under the centre mark with the keyboard', async ({ page }) => {
  const rivers = published.overlay('ro-rivers');
  const features = published.features(rivers.id);
  const river = features
    .filter((f) => f.properties['kind'] === 'river' && f.geometry.type === 'LineString')
    .sort((a, b) => Number(b.properties['lengthKm']) - Number(a.properties['lengthKm']))[1];
  const line = lines(river.geometry)[0];
  const point = line[Math.floor(line.length / 2)];
  const names = riversNear(features, point, 0.002);

  await page.goto(`gods-eye?layer=none&overlays=${rivers.id}&view=${point.join(',')},12`);
  await mapReady(page);
  const canvas = page.locator('canvas.maplibregl-canvas');
  await canvas.focus();
  await expect
    .poll(async () => {
      await page.keyboard.press('Enter');
      return card(page).count();
    })
    .toBe(1);
  const heading = (await card(page).getByRole('heading', { level: 2 }).textContent())?.trim();
  expect(names).toContain(heading);
});
