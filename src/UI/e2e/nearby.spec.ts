import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { audit } from './axe';
import { expect, mapReady, openPlaceTab, published, test } from './fixtures';

// "Points nearby" (wave 17, owner question 7): overlay points within 5 / 10 / 25 km of the selected place's bounding
// box, straight-line, nearest first, with each layer's credit. God's Eye lists only overlays already loaded; the place
// page loads the point overlays on a button. Expected names and counts are read from the built data.

const DATA = join(__dirname, '..', 'dist', 'locatrix-web', 'browser', 'data');
const RAIL = 'ro-rail-stations';
/** Sighișoara: a municipality with a station inside its bounding box (ro-rail-stations, uat RO_114514). */
const PLACE = published.entity('lau', 'Municipiul Sighișoara');

type Box = [number, number, number, number];

function placeBox(): Box {
  const bounds = JSON.parse(readFileSync(join(DATA, 'geo', 'RO', 'bounds-lau.json'), 'utf8')) as {
    bounds: Record<string, Box>;
  };
  return bounds.bounds[PLACE.id];
}

/** The test's own haversine (mean Earth radius), to the nearest point of the box: the oracle for the app's list. */
function kmFromBox([lng, lat]: [number, number], [w, s, e, n]: Box): number {
  const nearLng = Math.min(Math.max(lng, w), e);
  const nearLat = Math.min(Math.max(lat, s), n);
  if (nearLng === lng && nearLat === lat) {
    return 0;
  }
  const rad = (d: number) => (d * Math.PI) / 180;
  const a =
    Math.sin(rad(nearLat - lat) / 2) ** 2 +
    Math.cos(rad(lat)) * Math.cos(rad(nearLat)) * Math.sin(rad(nearLng - lng) / 2) ** 2;
  return 2 * 6371.0088 * Math.asin(Math.min(1, Math.sqrt(a)));
}

/** The rail stations within `km` of the place's box, nearest first, as the app orders them. */
function stationsWithin(km: number): { name: string; km: number }[] {
  const box = placeBox();
  return published
    .features(RAIL)
    .map((f) => ({
      name: String(f.properties['name']),
      id: String(f.properties['id']),
      km: kmFromBox(f.geometry.coordinates as [number, number], box),
    }))
    .filter((p) => p.km <= km)
    .sort(
      (a, b) =>
        a.km - b.km || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0) || (a.id < b.id ? -1 : 1),
    );
}

function countText(n: number, km: number): string {
  return `${n} point${n === 1 ? '' : 's'} within ${km} km (straight-line)`;
}

/** Overlay files the page fetched (GeoJSON under data/overlays/). */
function trackOverlays(page: Page): string[] {
  const seen: string[] = [];
  page.on('request', (r) => {
    const path = new URL(r.url()).pathname;
    if (path.includes('/data/overlays/') || path.includes('/bounds-')) {
      seen.push(path.slice(path.indexOf('/data/') + 6));
    }
  });
  return seen;
}

const dossier = (page: Page) => page.getByRole('complementary', { name: 'Place details' });

test.describe('points nearby', () => {
  test('God’s Eye lists the active point layer near the selected place, from the file already loaded', async ({
    page,
  }) => {
    test.slow(); // a map, a 517 KB overlay and axe over the dossier
    const fetched = trackOverlays(page);
    await page.goto(`gods-eye?place=${PLACE.id}&overlays=${RAIL}`);
    await mapReady(page);
    const nearby = dossier(page).getByTestId('nearby-points');
    await expect(nearby).toBeVisible();
    await expect(nearby).toContainText('Straight-line distance from the place');

    const within10 = stationsWithin(10);
    expect(within10.length).toBeGreaterThan(0);
    expect(within10[0]).toMatchObject({ name: 'Sighișoara', km: 0 });
    const layer = nearby.getByRole('region', {
      name: `Points nearby: ${published.overlay(RAIL).title}`,
    });
    await expect(layer).toContainText(countText(within10.length, 10));
    await expect(layer.locator('li').first()).toHaveText(
      "Sighișoara · inside the place's bounding box",
    );
    // The layer's credit: every source by name, with a licence link.
    for (const id of published.overlay(RAIL).sourceIds) {
      await expect(layer).toContainText(published.attribution(id));
    }

    // Keyboard: from 10 km to 25 km with the arrow key.
    const within25 = stationsWithin(25);
    await nearby.getByRole('radio', { name: '10 km' }).focus();
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Space');
    await expect(nearby.getByRole('radio', { name: '25 km' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    await expect(layer).toContainText(countText(within25.length, 25));
    const shown = Math.min(10, within25.length);
    await expect(layer.locator('li')).toHaveCount(shown);
    const last = within25[shown - 1];
    await expect(layer.locator('li').nth(shown - 1)).toContainText(last.name);

    // Only the overlay switched on was downloaded: the list adds no request.
    expect([...new Set(fetched.filter((p) => p.startsWith('overlays/')))]).toEqual([
      published.overlay(RAIL).path,
    ]);
    await audit(page);
  });

  test('God’s Eye shows no nearby list without an active point layer', async ({ page }) => {
    test.slow(); // the map page under load; the dossier, not the canvas, is what this test reads
    await page.goto(`gods-eye?place=${PLACE.id}`);
    await expect(dossier(page).getByRole('heading', { name: PLACE.name, level: 2 })).toBeVisible();
    await expect(dossier(page).locator('lx-place-dossier')).not.toContainText(
      'Loading every dataset',
    );
    await expect(dossier(page).getByTestId('nearby-points')).toHaveCount(0);
  });

  test('the place page loads a point layer only when its checkbox is ticked, then lists it with its credit', async ({
    page,
  }) => {
    test.slow(); // the place page, one overlay file and axe over the whole page
    const fetched = trackOverlays(page);
    await page.goto(`places/${PLACE.id}`);
    // "Points nearby" is in the Around tab (2026-12-09).
    await openPlaceTab(page, 'around');
    const section = page.locator('section[aria-labelledby="place-nearby"]');
    await expect(section.getByRole('heading', { name: 'Points nearby' })).toBeVisible();
    const railBox = section.getByRole('checkbox', { name: published.overlay(RAIL).title });
    await railBox.scrollIntoViewIfNeeded();
    await expect(railBox).not.toBeChecked();
    const listable = (published.catalog().overlays ?? []).filter(
      (o) => (o as { geometry?: string }).geometry === 'point' && !o.tiles,
    );
    await expect(section.getByRole('checkbox')).toHaveCount(listable.length);
    // The Overview's map may have read the level's bounds already; no point layer loads before one is ticked.
    const overlays = () => fetched.filter((p) => p.startsWith('overlays/'));
    expect(overlays(), 'nothing loads before a layer is ticked').toEqual([]);

    // Keyboard: Space ticks it.
    await railBox.focus();
    await page.keyboard.press('Space');
    await expect(railBox).toBeChecked();
    const layer = section.getByRole('region', {
      name: `Points nearby: ${published.overlay(RAIL).title}`,
    });
    await expect(layer).toContainText(countText(stationsWithin(10).length, 10));
    await expect(layer.locator('li').first()).toHaveText(
      "Sighișoara · inside the place's bounding box",
    );
    for (const id of published.overlay(RAIL).sourceIds) {
      await expect(layer).toContainText(published.attribution(id));
    }
    // Only that layer (and the place's extent) was downloaded, not the other point layers.
    expect(overlays()).toEqual([published.overlay(RAIL).path]);
    expect(new Set(fetched)).toEqual(
      new Set([published.overlay(RAIL).path, 'geo/RO/bounds-lau.json']),
    );
    await audit(page);

    // Unticked: the list goes, the file is not fetched again on ticking once more.
    await page.keyboard.press('Space');
    await expect(railBox).not.toBeChecked();
    await expect(layer).toHaveCount(0);
    await page.keyboard.press('Space');
    await expect(layer).toBeVisible();
    expect(fetched.filter((p) => p === published.overlay(RAIL).path).length).toBe(1);
  });
});
