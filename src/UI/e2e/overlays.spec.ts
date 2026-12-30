import {
  expect,
  formatted,
  mapReady,
  param,
  published,
  test,
  type OverlayFeature,
} from './fixtures';
import type { Page } from '@playwright/test';

// God's Eye phase C: map overlays (ADR-0013) and the bivariate mode. Expected values come from the published data.

const panel = (page: Page) => page.locator('.layers');
const card = (page: Page) => page.getByRole('complementary', { name: 'Map feature details' });
const toggle = (page: Page, title: string) =>
  panel(page).locator('mat-slide-toggle').filter({ hasText: title }).getByRole('switch');

test('switches an overlay on from the panel and downloads its file only then', async ({ page }) => {
  const stations = published.overlay('ro-weather-stations');
  const requests: string[] = [];
  page.on('request', (r) => r.url().includes('/overlays/') && requests.push(r.url()));

  await page.goto('gods-eye?layer=none');
  await mapReady(page);
  expect(requests).toEqual([]);

  await toggle(page, stations.title).click();
  await expect(panel(page)).toContainText(
    `${stations.period} · ${formatted(stations.featureCount, 0)} points`,
  );
  await expect.poll(() => param(page, 'overlays')).toBe(stations.id);
  await expect(panel(page).locator('footer')).toContainText(
    published.attribution(stations.sourceIds[0]),
  );
  expect(requests).toHaveLength(1);

  // Switched off, the layer leaves the map (its source's credit goes with it); on again, it is drawn again.
  const credit = page.locator('.maplibregl-ctrl-attrib');
  const attribution = published.attribution(stations.sourceIds[0]);
  await expect(credit).toContainText(attribution);
  await toggle(page, stations.title).click();
  await expect.poll(() => param(page, 'overlays')).toBeNull();
  await expect(credit).not.toContainText(attribution);
  await toggle(page, stations.title).click();
  await expect(credit).toContainText(attribution);
});

test('rates air-quality stations by their PM10 annual mean against the EU limits', async ({
  page,
}) => {
  const stations = published.features('ro-air-quality-stations');
  const bands = published
    .overlay('ro-air-quality-stations')
    .properties.find((p) => p.id === 'pm10Mean')!.bands!;
  const bandOf = (v: number) => bands.findIndex((b) => b.upTo === undefined || v <= b.upTo);
  const withMean = stations.filter((f) => typeof f.properties['pm10Mean'] === 'number');
  const top = withMean.reduce((a, b) =>
    Number(a.properties['pm10Mean']) >= Number(b.properties['pm10Mean']) ? a : b,
  );
  const max = Number(top.properties['pm10Mean']);
  await page.goto(
    `gods-eye?layer=none&overlays=ro-air-quality-stations&measures=ro-air-quality-stations:pm10Mean&feature=ro-air-quality-stations/${top.id}`,
  );
  const legend = panel(page).getByRole('list', { name: 'PM10 annual mean legend' });
  // One entry per published band, each with its station count; stations without a mean are counted apart.
  for (const [i, band] of bands.entries()) {
    const n = withMean.filter((f) => bandOf(Number(f.properties['pm10Mean'])) === i).length;
    await expect(legend.locator('li').nth(i)).toContainText(band.label);
    await expect(legend.locator('li').nth(i)).toContainText(`(${formatted(n, 0)})`);
  }
  await expect(legend).toContainText(
    `No value (${formatted(stations.length - withMean.length, 0)})`,
  );
  await expect(card(page)).toContainText(String(top.properties['pollutants']));
  await expect(card(page)).toContainText(String(top.properties['euCode']));
  await expect(card(page)).toContainText(`${formatted(max, 1)} µg/m³`);
  await expect(card(page)).toContainText(bands[bandOf(max)].label);
  await expect(card(page)).toContainText('Directive (EU) 2024/2881');
  await expect(card(page)).toContainText(
    `${formatted(Number(top.properties['pm10DaysAbove50']), 0)} days`,
  );
  await expect(card(page)).toContainText(
    `${formatted(Number(top.properties['pm10Capture']), 1)} %`,
  );
  await expect(card(page)).toContainText('90 % of the year');
  expect(param(page, 'measures')).toBe('ro-air-quality-stations:pm10Mean');

  // A station below the 90 % data capture rule shows its capture but no mean.
  const short = stations.find(
    (f) => typeof f.properties['pm10Capture'] === 'number' && f.properties['pm10Mean'] === null,
  )!;
  await page.goto(
    `gods-eye?layer=none&overlays=ro-air-quality-stations&feature=ro-air-quality-stations/${short.id}`,
  );
  const row = card(page).locator('dl > div').filter({ hasText: 'PM10 annual mean' });
  await expect(row).toContainText('Not available');
  await expect(card(page)).toContainText(
    `${formatted(Number(short.properties['pm10Capture']), 1)} %`,
  );
});

test('maps protected-area share against another indicator on a 3 × 3 grid', async ({ page }) => {
  const share = 'ro-protected-area-share/protected_area_share';
  const other = 'ro-education-per-capita/education_units_per_1000';
  await page.goto(`gods-eye?layer=${share}&compare=${other}`);
  await mapReady(page);

  const legend = panel(page).locator('lx-bivariate-legend');
  await expect(legend.locator('.cell')).toHaveCount(9);
  await expect(legend).toContainText('Area in protected natural areas');
  await expect(legend).toContainText('Education units per 1,000 inhabitants');
  await expect(legend).toContainText(`over the ${formatted(published.count('nuts3'), 0)} places`);
  await expect.poll(() => param(page, 'compare')).toBe(other);

  await page.getByRole('combobox', { name: 'Compare with a second indicator' }).click();
  await page.getByRole('option', { name: 'Nothing' }).click();
  await expect(legend).toHaveCount(0);
  await expect(panel(page).locator('lx-map-legend')).toBeVisible();
  await expect.poll(() => param(page, 'compare')).toBeNull();
});

/** Whether a GeoJSON polygon or multipolygon contains a point (even-odd ray casting over every ring). */
function contains(geometry: OverlayFeature['geometry'], [x, y]: [number, number]): boolean {
  const polygons = (
    geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates
  ) as number[][][][];
  let inside = false;
  for (const ring of polygons.flat()) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i];
      const [xj, yj] = ring[j];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) {
        inside = !inside;
      }
    }
  }
  return inside;
}

test('draws protected areas from vector tiles read by range requests, never the whole file', async ({
  page,
}) => {
  const areas = published.overlay('ro-protected-areas');
  expect(areas.tiles).toBeDefined();
  // A point in the Retezat mountains: the sites there come from the published features, not from a literal.
  const point: [number, number] = [22.85, 45.36];
  const names = published
    .features(areas.id)
    .filter((f) => contains(f.geometry, point))
    .map((f) => String(f.properties['name']));
  expect(names.length).toBeGreaterThan(0);

  const tileResponses: number[] = [];
  const files: string[] = [];
  page.on('response', (r) => {
    if (r.url().endsWith(areas.tiles!.path)) {
      tileResponses.push(r.status());
    }
    if (r.url().endsWith(areas.path)) {
      files.push(r.url());
    }
  });

  await page.goto(`gods-eye?layer=none&overlays=${areas.id}&view=${point.join(',')},11`);
  await mapReady(page);
  await expect(panel(page)).toContainText(`${formatted(areas.featureCount, 0)} areas`);

  const box = (await page.locator('canvas.maplibregl-canvas').boundingBox())!;
  // Tiles may arrive after the first hover; the browser sends no mousemove for an unchanged position, so each
  // try moves by a pixel (the sites around the point are much larger than that). The popup is read without
  // waiting for it, or the first try would block until the poll times out.
  const popup = page.locator('.lx-map-popup');
  let nudge = 0;
  await expect
    .poll(async () => {
      nudge = 1 - nudge;
      await page.mouse.move(box.x + box.width / 2 + nudge, box.y + box.height / 2);
      return (await popup.count()) > 0 ? ((await popup.first().textContent()) ?? '') : '';
    })
    .toMatch(new RegExp(names.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')));

  expect(tileResponses.length).toBeGreaterThan(0);
  expect(tileResponses.every((s) => s === 206)).toBe(true);
  expect(files).toEqual([]);
  await expect(panel(page).locator('footer')).toContainText(
    published.attribution(areas.sourceIds[0]),
  );
});
