import { expect, mapReady, published, test, type OverlayFeature } from './fixtures';
import type { Page } from '@playwright/test';

// Points of an overlay are drawn on the map with their icons (ADR-0109), the ones its legend shows. The built app gives no
// handle on its map, so two things are read from outside: the shapes the page draws for the map (the map asks for an
// icon's image when a layer in view needs it), and the pixels of a point on the screen.

const LAYER = 'ro-osm-fuel-charging-points';
const KIND = 'kind';

/** Records the outline of every icon drawn on a canvas, as the SVG path the icon table holds. */
async function recordShapes(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const shapes: string[] = [];
    Object.assign(window, { drawnShapes: shapes });
    window.Path2D = new Proxy(window.Path2D, {
      construct(target, args: [(Path2D | string)?]) {
        if (typeof args[0] === 'string') {
          shapes.push(args[0]);
        }
        return new target(...args);
      },
    });
  });
}

const drawnShapes = (page: Page) =>
  page.evaluate(() => (window as unknown as { drawnShapes: string[] }).drawnShapes);

/** A point with no other within about two kilometres, so it is neither covered nor grouped. */
function lonely(features: readonly OverlayFeature[], kind: string): [number, number] {
  const at = (f: OverlayFeature) => f.geometry.coordinates as [number, number];
  const found = features.find(
    (f) =>
      f.properties[KIND] === kind &&
      features.filter(
        (g) => Math.abs(at(g)[0] - at(f)[0]) < 0.02 && Math.abs(at(g)[1] - at(f)[1]) < 0.02,
      ).length === 1,
  );
  if (!found) {
    throw new Error(`No ${kind} of ${LAYER} stands alone`);
  }
  return at(found);
}

/** How far apart the lightest and the darkest pixel are (0–255) in a square of `side` px at the middle of the map. */
async function contrastAtCentre(page: Page, side: number): Promise<number> {
  const box = (await page.locator('canvas.maplibregl-canvas').boundingBox())!;
  const picture = await page.screenshot({
    clip: {
      x: box.x + box.width / 2 - side / 2,
      y: box.y + box.height / 2 - side / 2,
      width: side,
      height: side,
    },
  });
  return page.evaluate(async (base64) => {
    const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
    const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
    const context = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d')!;
    context.drawImage(bitmap, 0, 0);
    const { data } = context.getImageData(0, 0, bitmap.width, bitmap.height);
    const light: number[] = [];
    for (let i = 0; i < data.length; i += 4) {
      light.push(0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]);
    }
    return Math.max(...light) - Math.min(...light);
  }, picture.toString('base64'));
}

test('draws the points of an overlay with the icons its legend shows', async ({ page }) => {
  const overlay = published.overlay(LAYER);
  const features = published.features(LAYER);
  const kinds = [...new Set(features.map((f) => String(f.properties[KIND])))];
  expect(kinds.length).toBeGreaterThan(1);
  await recordShapes(page);

  const seen = new Set<string>();
  for (const kind of kinds) {
    const [lng, lat] = lonely(features, kind);
    await page.goto(`gods-eye?layer=none&overlays=${LAYER}&view=${lng},${lat},16`);
    await mapReady(page);

    // Only this kind is near, so what the map asked for is its icon.
    await expect.poll(async () => (await drawnShapes(page)).length).toBeGreaterThan(0);
    const shapes = new Set(await drawnShapes(page));
    const legend = page
      .locator('.overlay-item', { hasText: overlay.title })
      .locator('lx-map-marker svg path');
    await expect(legend).toHaveCount(kinds.length);
    const inLegend = await legend.evaluateAll((paths) => paths.map((p) => p.getAttribute('d')));
    const shown = [...shapes].filter((d) => inLegend.includes(d));
    expect(shown, `the map's icon for ${kind} is one of the legend's`).toHaveLength(1);
    seen.add(shown[0]);

    // Inside the disc of the point: one flat colour without an icon.
    await expect.poll(() => contrastAtCentre(page, 10)).toBeGreaterThan(60);
  }
  expect(seen.size, 'each kind has its own icon').toBe(kinds.length);
});
