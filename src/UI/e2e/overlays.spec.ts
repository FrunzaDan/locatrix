import { expect, formatted, mapReady, param, published, test } from './fixtures';
import type { Page } from '@playwright/test';

// God's Eye phase C: map overlays (ADR-0013) and the bivariate mode. Expected values come from the published data.

const panel = (page: Page) => page.locator('.layers');
const card = (page: Page) => page.getByRole('complementary', { name: 'Map feature details' });
const toggle = (page: Page, title: string) =>
  panel(page).locator('mat-slide-toggle').filter({ hasText: title }).getByRole('switch');

test('switches an overlay on from the panel and downloads its file only then', async ({ page }) => {
  const stations = published.overlay('weather-stations');
  const requests: string[] = [];
  page.on('request', (r) => r.url().includes('/overlays/') && requests.push(r.url()));

  await page.goto('/gods-eye?layer=none');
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
});

test('opens a weather station by clicking it, with the yearly values ANM data give', async ({
  page,
}) => {
  const station = published
    .features('weather-stations')
    .find((f) => f.properties['meanTemp'] !== null && f.properties['precipitation'] !== null)!;
  const [lng, lat] = station.geometry.coordinates as [number, number];

  // The station is at the centre of the map, clear of the panels.
  await page.goto(`/gods-eye?layer=none&overlays=weather-stations&view=${lng},${lat},9`);
  await mapReady(page);
  await expect(panel(page)).toContainText('points');
  const box = (await page.locator('canvas.maplibregl-canvas').boundingBox())!;
  await expect
    .poll(async () => {
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
      return card(page).count();
    })
    .toBe(1);

  await expect(card(page).getByRole('heading', { level: 2 })).toHaveText(
    String(station.properties['name']),
  );
  await expect(card(page)).toContainText(
    `${formatted(Number(station.properties['meanTemp']), 1)} °C`,
  );
  await expect(card(page)).toContainText(
    `${formatted(Number(station.properties['precipitation']), 0)} mm`,
  );
  await expect.poll(() => param(page, 'feature')).toBe(`weather-stations/${station.id}`);
});

test('links the strongest published earthquake to its USGS page and credits USGS', async ({
  page,
}) => {
  const overlay = published.overlay('earthquakes');
  const strongest = published
    .features('earthquakes')
    .reduce((top, f) =>
      Number(f.properties['magnitude']) > Number(top.properties['magnitude']) ? f : top,
    );

  await page.goto(`/gods-eye?layer=none&overlays=earthquakes&feature=earthquakes/${strongest.id}`);
  await expect(card(page).getByRole('heading', { level: 2 })).toHaveText(
    String(strongest.properties['name']),
  );
  await expect(card(page)).toContainText(formatted(Number(strongest.properties['magnitude']), 1));
  await expect(card(page).getByRole('link', { name: 'Open' })).toHaveAttribute(
    'href',
    String(strongest.properties['url']),
  );
  await expect(card(page)).toContainText(published.attribution(overlay.sourceIds[0]));
});

test('lists what an air-quality station measures', async ({ page }) => {
  const station = published
    .features('air-quality-stations')
    .find((f) => typeof f.properties['pollutants'] === 'string')!;
  await page.goto(
    `/gods-eye?layer=none&overlays=air-quality-stations&feature=air-quality-stations/${station.id}`,
  );
  await expect(card(page)).toContainText(String(station.properties['pollutants']));
  await expect(card(page)).toContainText(String(station.properties['euCode']));
});

test('rates air-quality stations by their PM10 annual mean against the EU limits', async ({
  page,
}) => {
  const stations = published.features('air-quality-stations');
  const bands = published
    .overlay('air-quality-stations')
    .properties.find((p) => p.id === 'pm10Mean')!.bands!;
  const bandOf = (v: number) => bands.findIndex((b) => b.upTo === undefined || v <= b.upTo);
  const withMean = stations.filter((f) => typeof f.properties['pm10Mean'] === 'number');
  const top = withMean.reduce((a, b) =>
    Number(a.properties['pm10Mean']) >= Number(b.properties['pm10Mean']) ? a : b,
  );
  const max = Number(top.properties['pm10Mean']);
  await page.goto(
    `/gods-eye?layer=none&overlays=air-quality-stations&measures=air-quality-stations:pm10Mean&feature=air-quality-stations/${top.id}`,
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
  expect(param(page, 'measures')).toBe('air-quality-stations:pm10Mean');

  // A station below the 90 % data capture rule shows its capture but no mean.
  const short = stations.find(
    (f) => typeof f.properties['pm10Capture'] === 'number' && f.properties['pm10Mean'] === null,
  )!;
  await page.goto(
    `/gods-eye?layer=none&overlays=air-quality-stations&feature=air-quality-stations/${short.id}`,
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
  await page.goto(`/gods-eye?layer=${share}&compare=${other}`);
  await mapReady(page);

  const legend = panel(page).locator('lx-bivariate-legend');
  await expect(legend.locator('.cell')).toHaveCount(9);
  await expect(legend).toContainText('Area in protected natural areas');
  await expect(legend).toContainText('Education units per 1,000 inhabitants');
  await expect(legend).toContainText(`over the ${formatted(published.count('nuts3'), 0)} places`);
  await expect.poll(() => param(page, 'compare')).toBe(other);

  await page.getByRole('combobox', { name: 'Compare with (bivariate)' }).click();
  await page.getByRole('option', { name: 'Nothing' }).click();
  await expect(legend).toHaveCount(0);
  await expect(panel(page).locator('lx-map-legend')).toBeVisible();
  await expect.poll(() => param(page, 'compare')).toBeNull();
});
