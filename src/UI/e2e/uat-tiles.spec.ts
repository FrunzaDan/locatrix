import { expect, formatted, mapReady, param, published, test } from './fixtures';
import type { Page, Response } from '@playwright/test';

// Municipality (UAT) boundaries drawn from vector tiles (ADR-0016, 2026-12-02 amendment): Range reads, recolouring,
// hover, selection, framing, and the GeoJSON export that still downloads the file on demand.

const POPULATION = 'ro-population-uat/population_domicile';

interface TiledCountry {
  boundaries: Record<string, string>;
  boundaryTiles?: Record<string, { path: string; layer: string; boundsPath: string }>;
}
const country = () => published.catalog().countries[0] as unknown as TiledCountry;

/** Status codes of the UAT archive's responses and every UAT GeoJSON URL requested. */
function watch(page: Page): { tiles: number[]; geojson: string[] } {
  const tiles = country().boundaryTiles!['lau'];
  const seen = { tiles: [] as number[], geojson: [] as string[] };
  page.on('response', (r: Response) => {
    if (r.url().endsWith(tiles.path)) {
      seen.tiles.push(r.status());
    }
    if (r.url().endsWith(country().boundaries['lau'])) {
      seen.geojson.push(r.url());
    }
  });
  return seen;
}

/** Moves the pointer by a pixel per try (tiles may arrive after the first hover) and returns the tooltip text. */
async function hoverText(page: Page): Promise<() => Promise<string>> {
  const box = (await page.locator('canvas.maplibregl-canvas').boundingBox())!;
  const popup = page.locator('.lx-map-popup');
  let nudge = 0;
  return async () => {
    nudge = 1 - nudge;
    await page.mouse.move(box.x + box.width / 2 + nudge, box.y + box.height / 2);
    return (await popup.count()) > 0 ? ((await popup.first().textContent()) ?? '') : '';
  };
}

test('the catalog lists the UAT tiles next to their GeoJSON', () => {
  expect(country().boundaryTiles?.['lau']).toMatchObject({ layer: 'lau' });
  expect(country().boundaries['lau']).toBeTruthy();
});

test('God’s Eye colours, names and selects a municipality from the tiles', async ({ page }) => {
  const uat = published.entity('lau', 'Municipiul Cluj-Napoca');
  const value = published.value('ro-population-uat', 'population_domicile', uat.id, '2026');
  const seen = watch(page);

  await page.goto(`/gods-eye?layer=${POPULATION}&period=2026&view=23.6,46.77,9`);
  await mapReady(page);
  const read = await hoverText(page);
  await expect.poll(read).toContain(uat.name);
  await expect.poll(read).toContain(formatted(value, 0));

  const box = (await page.locator('canvas.maplibregl-canvas').boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect.poll(() => param(page, 'place')).toBe(uat.id);
  await expect(
    page.getByRole('complementary', { name: 'Place details' }).getByRole('heading', { level: 2 }),
  ).toHaveText(uat.name);

  expect(seen.tiles.length).toBeGreaterThan(0);
  expect(seen.tiles.every((s) => s === 206)).toBe(true);
  expect(seen.geojson).toEqual([]);
});

test('Explore maps every municipality from the tiles and exports the GeoJSON on demand', async ({
  page,
}) => {
  const seen = watch(page);
  await page.goto('/explore?dataset=ro-population-uat&indicator=population_domicile&level=lau');
  await mapReady(page);
  await expect.poll(() => seen.tiles.length).toBeGreaterThan(0);
  expect(seen.tiles.every((s) => s === 206)).toBe(true);
  expect(seen.geojson).toEqual([]);

  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: /GeoJSON/ }).click();
  const file = JSON.parse(
    await (await download).createReadStream().then(async (stream) => {
      const chunks: Buffer[] = [];
      for await (const chunk of stream) {
        chunks.push(chunk as Buffer);
      }
      return Buffer.concat(chunks).toString('utf8');
    }),
  ) as { features: { id: string; properties: { value: number | null } }[] };
  expect(file.features).toHaveLength(published.count('lau'));
  expect(seen.geojson).toHaveLength(1);
});
