import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Locator, Page } from '@playwright/test';
import { audit } from './axe';
import { expect, formatted, mapReady, param, published, test } from './fixtures';

// "The air at the nearest station" (view `air`, ADR-0108): the nearest station, its distance and its yearly means are
// worked out here again from the published stations and centres. Skips itself where the country does not fill the view.

interface Figure {
  id: string;
  number?: number;
  layers?: string[];
  label: { en: string };
}
interface Mean {
  year: string;
  /** null: the station has no yearly mean that year. */
  value: number | null;
  unit: string;
  decimals: number;
  bands: { upTo?: number; label: string }[];
}
interface Station {
  name: string;
  placeId: string;
  km: number;
  /** Oldest year first. */
  means: Mean[];
}

const DATA = join(__dirname, '..', 'dist', 'locatrix-web', 'browser', 'data');
const json = <T>(path: string) => JSON.parse(readFileSync(join(DATA, path), 'utf8')) as T;
const figures = (): Figure[] =>
  existsSync(join(DATA, 'content', 'RO.json'))
    ? (json<{ views?: { id: string; figures: Figure[] }[] }>('content/RO.json').views?.find(
        (v) => v.id === 'air',
      )?.figures ?? [])
    : [];
const layerId = () => figures()[0].layers![0];
const maxKm = () => figures()[0].number!;

/** Kilometres on the sphere between two [longitude, latitude] points. */
function km([lng1, lat1]: readonly number[], [lng2, lat2]: readonly number[]): number {
  const rad = (degrees: number) => (degrees * Math.PI) / 180;
  const h =
    Math.sin(rad(lat2 - lat1) / 2) ** 2 +
    Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(rad(lng2 - lng1) / 2) ** 2;
  return 2 * 6371.0088 * Math.asin(Math.sqrt(h));
}

/** The nearest published station with a yearly mean of the pollutant in any year. */
function nearest(placeId: string, pollutant: string): Station {
  const layer = published.overlay(layerId());
  const own = `${pollutant}Mean`;
  const years = layer.properties
    .filter((p) => p.id.startsWith(own))
    .map((p) => ({ ...p, year: p.id.slice(own.length) || layer.period }))
    .sort((a, b) => a.year.localeCompare(b.year));
  const centre = json<{ centres: Record<string, number[]> }>('geo/RO/centres.json').centres[
    placeId
  ];
  const [first] = published
    .features(layer.id)
    .map(({ properties, geometry }) => ({
      name: String(properties['name']),
      placeId: String(properties['uat']),
      km: km(centre, geometry.coordinates as number[]),
      means: years.map((y) => ({
        year: y.year,
        value: properties[y.id] as number | null,
        unit: y.unit!,
        decimals: y.decimals!,
        bands: y.bands!,
      })),
    }))
    .filter((s) => s.means.some((m) => m.value !== null))
    .sort((a, b) => a.km - b.km);
  return first;
}
const latest = (station: Station) => station.means.filter((m) => m.value !== null).at(-1)!;

/** Opens the environment tab and brings the card on screen: only then does it load the stations. */
async function open(page: Page, id: string, base = ''): Promise<Locator> {
  await page.goto(`${base}places/${id}?tab=environment`);
  const card = page.getByTestId('place-air');
  await card.scrollIntoViewIfNeeded();
  await expect(card.getByTestId('air-pm25')).toBeVisible();
  return card;
}

test.beforeEach(() => {
  test.skip(figures().length === 0, 'The country does not fill the view');
});

test('a city: the nearest station, its distance and its yearly means; the map link; axe passes', async ({
  page,
}) => {
  const { id } = published.entity('lau', 'Municipiul Cluj-Napoca');
  const station = nearest(id, 'pm25');
  expect(Math.round(station.km * 10) / 10).toBeLessThanOrEqual(maxKm());
  const card = await open(page, id);
  await expect(card.getByTestId('air-none-near')).toHaveCount(0);

  const pm25 = card.getByTestId('air-pm25');
  await expect(pm25.locator('.station')).toContainText(`Station ${station.name} ·`);
  await expect(pm25.locator('.station')).toContainText(`${formatted(station.km, 1)} km away`);
  const { year, value, unit, decimals, bands } = latest(station);
  await expect(pm25.locator('.latest strong')).toHaveText(`${formatted(value!, decimals)} ${unit}`);
  await expect(pm25.locator('.latest')).toContainText(`yearly mean in ${year}`);
  await expect(pm25.locator('.latest .band')).toContainText(
    bands.find((b) => b.upTo === undefined || Math.round(value! * 10) / 10 <= b.upTo)!.label,
  );
  const years = pm25.locator('table').first();
  await expect(years.locator('thead th')).toHaveText(station.means.map((m) => m.year));
  await expect(years.locator('tbody td')).toContainText(
    station.means.map((m) => (m.value === null ? '–' : formatted(m.value, m.decimals))),
  );
  await pm25.locator('summary').click();
  await audit(page);

  await card.getByRole('link', { name: 'See the stations on the map' }).click();
  await expect(page).toHaveURL(/\/gods-eye\?/);
  await mapReady(page);
  expect(param(page, 'overlays')).toBe(layerId());
  const layer = published.overlay(layerId());
  await expect(page.locator('.layers')).toContainText(
    `${layer.period} · ${formatted(layer.featureCount, 0)} points`,
  );
});

test('a village far from every station: nobody knows, the nearest ones by name, no value', async ({
  page,
}) => {
  const { id } = published.entity('lau', 'Biertan');
  const card = await open(page, id);
  await expect(card.getByTestId('air-none-near')).toContainText(
    `No official station still in use within ${maxKm()} km has a yearly mean for any of these. We do not know how clean or polluted the air is here.`,
  );
  for (const { id: pollutant, label } of figures()) {
    const station = nearest(id, pollutant);
    expect(Math.round(station.km * 10) / 10).toBeGreaterThan(maxKm());
    const place = published.entities().find((e) => e.id === station.placeId)!;
    await expect(card.getByTestId(`air-${pollutant}`)).toHaveText(
      `${label.en}: ${station.name} (${place.name}), ${formatted(station.km, 1)} km`,
    );
  }
  await expect(card.locator('table')).toHaveCount(0);
  await expect(card).not.toContainText('µg/m³');
});

test('reads in Romanian on a 360 px phone without scrolling sideways', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  const { id } = published.entity('lau', 'Municipiul Cluj-Napoca');
  const card = await open(page, id, '/ro/');
  await expect(card.getByRole('heading', { level: 2 })).toContainText(
    'Aerul la cea mai apropiată stație',
  );
  const { value, unit, decimals } = latest(nearest(id, 'pm25'));
  const written = value!.toLocaleString('ro-RO', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  await expect(card.getByTestId('air-pm25').locator('.latest')).toContainText(`${written} ${unit}`);
  for (const summary of await card.locator('summary').all()) {
    await summary.click();
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});

test('a county has no such card and does not ask for the stations', async ({ page }) => {
  const asked: string[] = [];
  page.on('request', (r) => asked.push(r.url()));
  await page.goto(`places/${published.entity('nuts3', 'Cluj').id}?tab=environment`);
  await expect(page.locator('[id^="place-ds-"]').first()).toBeVisible();
  await expect(page.getByTestId('place-air')).toHaveCount(0);
  expect(asked.filter((u) => u.includes(layerId()))).toEqual([]);
});
