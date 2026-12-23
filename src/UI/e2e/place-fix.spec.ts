import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { audit } from './axe';
import { expect, mapReady, openPlaceTab, published, test } from './fixtures';

// Wave 18, agent C: the place-page fixes. "Show departures" says what it loads; "Two sources" prints with its tab ("Data
// and sources"), the only one that asks for it (2026-12-22: a print holds the open tab). Since finishing wave 1
// (2026-12-14) a place without a station is not offered the button at all (the stop index `timetable-stops/<CC>.json`
// says which places have one).

const DATA = join(__dirname, '..', 'dist', 'locatrix-web', 'browser', 'data');
const dossier = (page: Page) => page.getByRole('complementary', { name: 'Place details' });

interface Station {
  placeId?: string;
}
const stations = (
  JSON.parse(readFileSync(join(DATA, 'timetables', 'RO.json'), 'utf8')) as { stations: Station[] }
).stations;

test('"Show departures" says what it loads, and is not offered for a place without a station', async ({
  page,
}) => {
  test.slow(); // the map page, then the timetable file
  const withStation = stations.find((s) => s.placeId)!.placeId!;
  const stationPlaces = new Set(stations.map((s) => s.placeId));
  const without = published.entities().find((e) => e.level === 'lau' && !stationPlaces.has(e.id))!;
  const downloads: string[] = [];
  page.on('request', (r) => {
    if (r.url().includes('/timetables/')) {
      downloads.push(r.url());
    }
  });

  await page.goto(`gods-eye?place=${without.id}`);
  await mapReady(page);
  await expect(dossier(page)).toContainText(without.name);
  await expect(dossier(page).getByTestId('timetable-show-departures')).toHaveCount(0);
  expect(downloads).toEqual([]);

  await page.goto(`gods-eye?place=${withStation}`);
  await mapReady(page);
  await expect(dossier(page)).toContainText('Loads the timetable');
  expect(downloads).toEqual([]);
  await dossier(page).getByTestId('timetable-show-departures').click();
  await expect(dossier(page).getByTestId('timetable-departures')).toBeVisible();
  await expect(dossier(page).getByTestId('timetable-no-station')).toHaveCount(0);
  await audit(page);
});

test('"Two sources" prints with its tab, and another tab printed does not ask for it', async ({
  page,
}) => {
  test.skip(!existsSync(join(DATA, 'checks.json')), 'No checks.json is published.');
  const findings = (
    JSON.parse(readFileSync(join(DATA, 'checks.json'), 'utf8')) as {
      findings: { level: string; tests: { places: { geoId: string }[] }[] }[];
    }
  ).findings.filter((f) => f.level === 'nuts3');
  const listed = findings.flatMap((f) => f.tests.flatMap((t) => t.places.map((p) => p.geoId)));
  const county = published.entities().find((e) => e.level === 'nuts3' && listed.includes(e.id));
  test.skip(!county, 'No county is listed by a two-source check.');
  const asked: string[] = [];
  page.on('request', (r) => {
    if (r.url().endsWith('/data/checks.json')) {
      asked.push(r.url());
    }
  });
  await page.goto(`places/${county!.id}`);
  await expect(page.getByTestId('place-overview')).toBeVisible();
  await expect(page.locator('div.tab-panel[data-tab-panel="data"]')).toBeHidden();
  await expect(page.locator('lx-place-nearby')).toBeAttached();
  const section = page.locator('section[aria-labelledby="place-two-sources"]');
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('.print-colophon')).toBeVisible();
  await expect(section).toHaveCount(0);
  expect(asked, 'not loaded to print the Overview').toEqual([]);

  await page.emulateMedia({ media: 'screen' });
  await openPlaceTab(page, 'data');
  await page.emulateMedia({ media: 'print' });
  await expect(section.getByRole('heading', { level: 2, name: 'Two sources' })).toBeVisible();
  expect(asked.length).toBe(1);
});
