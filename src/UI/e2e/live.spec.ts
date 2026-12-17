import type { Page } from '@playwright/test';
import { audit } from './axe';
import { expect, formatted, mapReady, param, published, test } from './fixtures';
import { liveLayers, liveUrl, stubEvents, stubLive } from './live-stub';

// Live layers in God's Eye (ADR-0050, wave 16 agent N), with the feed stubbed (no network): off by default, switched
// on, the chip and its states, a failed feed, the table rows, the L summary, the link round trip, axe in light and
// dark. The layer, its URL template and its source come from the published catalog.

const [LAYER] = liveLayers();
const live = (page: Page) => page.locator('lx-gods-eye-live');
/** The live section of the timeline bar (wave B, ADR-0074): History | Now and the window. */
const liveTime = (page: Page) => page.locator('lx-gods-eye-timeline [data-testid="timeline-live"]');
const chip = (page: Page) => live(page).locator('.chip');
const source = () =>
  (
    published.catalog() as unknown as {
      sources: { id: string; name: string; licence: { url: string } }[];
    }
  ).sources.find((s) => s.id === LAYER.sourceIds[0])!;

async function switchOn(page: Page): Promise<void> {
  await live(page).getByRole('switch', { name: LAYER.title }).click();
  await expect(chip(page)).toContainText(`${LAYER.title} is live.`);
}

test('the catalog lists a live layer with an https feed and a registered source', () => {
  expect(LAYER).toBeDefined();
  expect(LAYER.url.startsWith('https://')).toBe(true);
  expect(source()).toBeDefined();
});

test('every live layer is off by default and nothing is fetched', async ({ page }) => {
  const asked = await stubLive(page);
  await page.goto('gods-eye');
  await mapReady(page);
  await expect(live(page).getByRole('switch', { name: LAYER.title })).toHaveAttribute(
    'aria-checked',
    'false',
  );
  await expect(chip(page)).toHaveCount(0);
  await page.waitForTimeout(1500);
  expect(asked).toEqual([]);
  expect(param(page, 'live')).toBeNull();
});

test('switched on: the chip, the source, the state, the window and the link round trip', async ({
  page,
}) => {
  const asked = await stubLive(page);
  await page.goto('gods-eye');
  await mapReady(page);
  await switchOn(page);
  await expect(chip(page)).toContainText('Live · not checked by Locatrix');
  await expect(chip(page)).toContainText(/updated \d\d:\d\d \(\d+ s ago\)/);
  await expect(chip(page).getByRole('link', { name: source().name })).toBeVisible();
  await expect(chip(page).locator(`a[href="${source().licence.url}"]`)).toHaveCount(1);
  const events = stubEvents();
  await expect(live(page)).toContainText(`${events.length} earthquakes in the last 24 hours`);
  await expect.poll(() => param(page, 'live')).toBe(LAYER.id);

  // Another window: its own catalog URL, kept in the link.
  await liveTime(page).getByRole('radio', { name: '7 d' }).click();
  await expect.poll(() => param(page, 'lwin')).toBe('week');
  await expect(live(page)).toContainText('in the last 7 days');
  // Only the catalog's URLs were asked, never faster than the layer's cadence (one per window here).
  expect(asked).toEqual([liveUrl(LAYER, 'day'), liveUrl(LAYER, 'week')]);

  // The link opens the same: the layer on, the window chosen, its URL fetched.
  await page.reload();
  await mapReady(page);
  await expect(chip(page)).toContainText(`${LAYER.title} is live.`);
  await expect(liveTime(page).getByRole('radio', { name: '7 d' })).toHaveAttribute(
    'aria-checked',
    'true',
  );
  expect(asked.at(-1)).toBe(liveUrl(LAYER, 'week'));
});

test("a link with a live layer's former id opens it, rewritten to its current id", async ({
  page,
}) => {
  const former = LAYER.formerIds?.[0];
  test.skip(!former, 'the published catalog lists no former live id');
  const asked = await stubLive(page);
  await page.goto(`gods-eye?live=${former}`);
  await mapReady(page);
  await expect(chip(page)).toContainText(`${LAYER.title} is live.`);
  await expect.poll(() => param(page, 'live')).toBe(LAYER.id);
  expect(asked).toEqual([liveUrl(LAYER, 'day')]);
});

test('a feed that cannot be read is said to have failed', async ({ page }) => {
  await stubLive(page, { fail: true });
  await page.goto(`gods-eye?live=${LAYER.id}`);
  await mapReady(page);
  await expect(chip(page)).toContainText(
    `${LAYER.title} could not be loaded. Locatrix will try again.`,
  );
  await expect(page.locator('.stage > [role="status"]').first()).toContainText(
    'could not be loaded',
  );
});

test('a layer of a feed kind this build cannot read is said in the panel, never fetched or drawn', async ({
  page,
}) => {
  // The published catalog with the layer's feed kind changed to one no adapter reads (ADR-0063); still drawn as points.
  await page.route('**/data/catalog.json', async (route) => {
    const response = await route.fetch();
    const catalog = (await response.json()) as { live?: { id: string; feed: string }[] };
    for (const layer of catalog.live ?? []) {
      if (layer.id === LAYER.id) {
        layer.feed = 'gtfs-rt';
      }
    }
    await route.fulfill({ response, json: catalog });
  });
  const warnings: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'warning') {
      warnings.push(m.text());
    }
  });
  const asked = await stubLive(page);
  await page.goto(`gods-eye?live=${LAYER.id}`);
  await mapReady(page);
  await expect(live(page).locator('.unknown-kind')).toContainText(
    `${LAYER.title} is not shown: this version of Locatrix cannot read its feed (kind "gtfs-rt").`,
  );
  await expect(live(page).getByRole('switch', { name: LAYER.title })).toHaveCount(0);
  await expect(chip(page)).toHaveCount(0);
  await page.waitForTimeout(1500);
  expect(asked).toEqual([]);
  expect(param(page, 'live')).toBeNull();
  expect(warnings.some((w) => w.includes(`"${LAYER.id}": unknown feed kind "gtfs-rt"`))).toBe(true);
  await audit(page);
});

test('live events are rows of the table view', async ({ page }) => {
  await stubLive(page);
  await page.goto(`gods-eye?live=${LAYER.id}&table=1`);
  await mapReady(page);
  const table = page.locator('lx-feature-table.live-table');
  const [strongest] = stubEvents();
  await expect(table).toContainText(strongest.place);
  await expect(table).toContainText(`M ${formatted(strongest.magnitude, 1)}`);
  await expect(table).toContainText(`${formatted(strongest.depthKm, 0)} km deep`);
  await audit(page);
});

test('L on the map reads the live summary once', async ({ page }) => {
  await stubLive(page);
  await page.goto(`gods-eye?live=${LAYER.id}`);
  await mapReady(page);
  await expect(chip(page)).toContainText('is live.');
  const canvas = page.locator('canvas.maplibregl-canvas');
  await canvas.focus();
  await page.keyboard.press('l');
  const [strongest] = stubEvents();
  const region = page.locator('.live-summary-region');
  await expect(region).toContainText(`3 earthquakes in the last 24 hours`);
  await expect(region).toContainText(strongest.place);
  // The key is in the map's list of keys.
  await page.keyboard.press('?');
  await expect(page.getByRole('dialog')).toContainText('Read the live summary');
});

test('History pauses the live layers and Now resumes them', async ({ page }) => {
  const asked = await stubLive(page);
  // A fill, so the timeline has a published period to say (God's Eye opens with none).
  await page.goto(`gods-eye?layer=ro-gdp-nuts3/gdp_per_inhabitant&live=${LAYER.id}`);
  await mapReady(page);
  await expect(chip(page)).toContainText('is live.');
  await liveTime(page).getByRole('radio', { name: 'History' }).click();
  await expect(chip(page)).toContainText('paused while the map shows history');
  await liveTime(page).getByRole('radio', { name: 'Now' }).click();
  await expect(chip(page)).toContainText('is live.');
  await expect(liveTime(page)).toContainText('Latest published:');
  expect(asked.every((url) => url === liveUrl(LAYER, 'day'))).toBe(true);
});

test('the live section and the dossier pass axe in light and dark', async ({ page }) => {
  test.slow(); // the map, the dossier and four axe runs: 47–56 s alone (2026-12-06), so 60 s fails under load
  await stubLive(page);
  const [strongest] = stubEvents();
  // The municipality the strongest event lies in (published with the overlay), so "Around here now" lists it.
  const uat = published.features('ro-earthquakes').find((f) => f.id === strongest.id)!.properties[
    'uat'
  ] as string;
  await page.goto(`gods-eye?live=${LAYER.id}&place=${uat}`);
  await mapReady(page);
  await expect(chip(page)).toContainText('is live.');
  const nearby = page.locator('lx-live-nearby');
  await expect(nearby).toContainText('Around here now');
  await expect(nearby).toContainText(strongest.place);
  await audit(page);
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.reload();
  await mapReady(page);
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(chip(page)).toContainText('is live.');
  await expect(nearby).toContainText(strongest.place);
  await audit(page);
});
