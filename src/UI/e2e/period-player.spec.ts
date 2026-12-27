import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import type { Locator, Page } from '@playwright/test';
import { expect, mapReady, param, published, test, zoomOf } from './fixtures';

// Play through time (wave 11, agent H): the period player on Explore and God's Eye. Periods come from the published
// manifest of a dataset published per year (ADR-0009 amendment), never typed in.

const DATA_DIR = join(__dirname, '..', 'dist', 'locatrix-web', 'browser', 'data');

/** A dataset published per year at county and municipality level, and one of its indicators. */
const DATASET = process.env['E2E_PLAY_DATASET'] ?? 'ro-dwelling-stock';
const INDICATOR = process.env['E2E_PLAY_INDICATOR'] ?? 'dwellings_stock';

/** The indicator's periods at a level, oldest first, as the manifest lists them. */
function periods(level: string): string[] {
  const manifest = JSON.parse(
    readFileSync(join(DATA_DIR, published.dataset(DATASET).observationsPath), 'utf8'),
  ) as { coverage: Record<string, Record<string, string[]>> };
  return manifest.coverage[INDICATOR][level];
}

/** Explore's player, over its map. */
const playerOf = (page: Page) => page.locator('.map-card lx-period-player');

/**
 * Steps three periods forward; after each, the period select, the legend and the URL follow. `player` holds the period
 * player when it is not beside the select (God's Eye's timeline bar, wave B).
 */
async function stepThree(
  page: Page,
  scope: Locator,
  from: string[],
  player: Locator = scope,
): Promise<void> {
  for (const period of from.slice(1, 4)) {
    await player.getByRole('button', { name: 'Next period' }).click();
    await expect(scope.getByRole('combobox', { name: 'Period' })).toContainText(period);
    await expect(scope.locator('lx-map-legend').first()).toContainText(`, ${period}`);
    await expect.poll(() => param(page, 'period')).toBe(period);
    await expect(player.locator('lx-period-player .announcement')).toHaveText(period);
  }
}

test('steps through three periods on Explore, then plays two on one colour scale', async ({
  page,
}) => {
  const all = periods('nuts3');
  const from = all.slice(-4);
  const name = published.dataset(DATASET).indicators.find((i) => i.id === INDICATOR)!.name;
  await page.goto(`explore?dataset=${DATASET}&indicator=${INDICATOR}&period=${from[0]}`);
  await mapReady(page);
  const filters = page.locator('.filters');
  const legend = page.locator('.map-card lx-map-legend');
  await expect(legend).toContainText(`${name}, ${from[0]}`);

  await stepThree(page, page.locator('body'), from);

  // Play from the one before the latest: both years load, then one scale holds over them.
  await playerOf(page).getByRole('button', { name: 'Previous period' }).click();
  await playerOf(page).getByRole('button', { name: 'Play through the periods' }).click();
  const fixed = `colours fixed over ${from[2]}–${from[3]}`;
  await expect(legend).toContainText(fixed);
  await expect(playerOf(page).locator('.status')).toContainText(`Played to ${from[3]}.`);
  await expect.poll(() => param(page, 'period')).toBe(from[3]);
  // No autoplay in the link: it keeps the period shown only.
  expect(new URL(page.url()).searchParams.has('play')).toBe(false);

  // A period chosen in the select ends the play: the map reads as before.
  await filters.getByRole('combobox', { name: 'Period' }).click();
  await page.getByRole('option', { name: from[0], exact: true }).click();
  await expect(legend).toContainText(`${name}, ${from[0]}`);
  await expect(legend).not.toContainText('colours fixed');
});

test('steps through three periods on God’s Eye', async ({ page }) => {
  const from = periods('nuts3').slice(-4);
  await page.goto(`gods-eye?layer=${DATASET}/${INDICATOR}&period=${from[0]}`);
  await mapReady(page);
  const panel = page.locator('.layers');
  await expect(panel.locator('lx-map-legend')).toContainText(`, ${from[0]}, by county`);
  await stepThree(page, panel, from, page.locator('lx-gods-eye-timeline'));
  await expect(panel.locator('lx-map-legend')).toContainText(`, ${from[3]}, by county`);
});

test('plays a per km² view on God’s Eye on one fixed colour scale', async ({ page }) => {
  const from = periods('nuts3').slice(-3);
  await page.goto(`gods-eye?layer=${DATASET}/${INDICATOR}&values=km2&period=${from[0]}`);
  await mapReady(page);
  const panel = page.locator('.layers');
  const legend = panel.locator('lx-map-legend');
  const bar = page.locator('lx-gods-eye-timeline');
  await expect(panel.getByRole('combobox', { name: 'Values' })).toContainText('Per km²');
  await expect(legend).toContainText('per km²');
  await expect(legend).toContainText('(computed)');

  await bar.getByRole('combobox', { name: 'Speed' }).click();
  await page.getByRole('option', { name: 'Fast' }).click();
  await bar.getByRole('button', { name: 'Play through the periods' }).click();
  // Three frames on one scale: the legend says the colours are fixed, the view stays per km².
  await expect(bar.locator('lx-period-player .status')).toContainText(`Played to ${from[2]}.`, {
    timeout: 30_000,
  });
  await expect(legend).toContainText(`colours fixed over ${from[0]}–${from[2]}`);
  await expect(legend).toContainText(`, ${from[2]}, by county`);
  await expect(legend).toContainText('per km²');
  await expect.poll(() => param(page, 'period')).toBe(from[2]);
  expect(param(page, 'values')).toBe('km2');
});

test('holds the level on God’s Eye while it plays: zooming in keeps counties until the play ends', async ({
  page,
}) => {
  const from = periods('nuts3').slice(-4);
  await page.goto(`gods-eye?layer=${DATASET}/${INDICATOR}&period=${from[0]}`);
  await mapReady(page);
  const panel = page.locator('.layers');
  const legend = panel.locator('lx-map-legend');
  // The player and its level-held note are in the timeline bar (wave B, ADR-0074).
  const bar = page.locator('lx-gods-eye-timeline');
  const status = bar.locator('lx-period-player .status');
  await expect(legend).toContainText(', by county');

  await bar.getByRole('combobox', { name: 'Speed' }).click();
  await page.getByRole('option', { name: 'Slow' }).click();
  await bar.getByRole('button', { name: 'Play through the periods' }).click();
  await expect(legend).toContainText('colours fixed over');

  // Zoom in past the municipality level while it plays: the map zooms, the level stays, and the panel says why.
  const map = page.getByRole('application');
  await map.focus();
  await expect
    .poll(async () => {
      await page.keyboard.press('Equal');
      return zoomOf(page);
    })
    .toBeGreaterThanOrEqual(8);
  await expect(bar.locator('.level-held')).toContainText(
    'The map stays by county while it plays; pause or stop to see it by municipality (UAT).',
  );
  await expect(legend).toContainText(', by county');
  await expect(legend).toContainText('colours fixed over');
  expect(await status.textContent()).not.toContain('Played to');

  // At the end of the play the level follows the zoom again, and the map reads as before.
  await expect(legend).toContainText('by municipality (UAT)', { timeout: 30_000 });
  await expect(bar.locator('.level-held')).toHaveCount(0);
  await expect(legend).not.toContainText('colours fixed');
});

test('plays ten years by municipality, loading each yearly file once (bytes reported)', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const ten = periods('lau').slice(-10);
  const years = new Map<string, number>();
  let duplicate = 0;
  page.on('response', async (response) => {
    const match = /\/datasets\/[^/]+\/years\/(\d{4})\.json/.exec(response.url());
    if (match && response.url().includes(`/${DATASET}/`)) {
      const bytes = (await response.body()).length;
      duplicate += years.has(match[1]) ? 1 : 0;
      years.set(match[1], bytes);
    }
  });
  await page.goto(`explore?dataset=${DATASET}&indicator=${INDICATOR}&level=lau&period=${ten[0]}`);
  await mapReady(page);
  const filters = page.locator('.filters');
  await expect(filters.getByRole('combobox', { name: 'Period' })).toContainText(ten[0]);
  await expect.poll(() => years.size).toBe(1);
  const opened = [...years.values()].reduce((a, b) => a + b, 0);

  await playerOf(page).getByRole('combobox', { name: 'Speed' }).click();
  await page.getByRole('option', { name: 'Fast' }).click();
  await playerOf(page).getByRole('button', { name: 'Play through the periods' }).click();
  await expect(playerOf(page).locator('.status')).toContainText(`Played to ${ten[9]}.`, {
    timeout: 90_000,
  });
  await expect(page.locator('.map-card lx-map-legend')).toContainText(
    `colours fixed over ${ten[0]}–${ten[9]}`,
  );
  expect([...years.keys()].sort()).toEqual(ten);
  expect(duplicate).toBe(0);

  const raw = [...years.values()].reduce((a, b) => a + b, 0);
  const gzip = ten
    .map(
      (y) =>
        gzipSync(readFileSync(join(DATA_DIR, 'datasets', DATASET, 'years', `${y}.json`))).length,
    )
    .reduce((a, b) => a + b, 0);
  test.info().annotations.push({
    type: 'bytes',
    description: `${DATASET} at lau, ${ten[0]}–${ten[9]}: ${years.size} yearly files, ${raw} bytes (${opened} on opening, ${raw - opened} for the play; ${gzip} gzipped)`,
  });
  console.log(test.info().annotations.at(-1)?.description);
});

test('the player fits the page at 320 px, its controls wrapped', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto(`explore?dataset=${DATASET}&indicator=${INDICATOR}`);
  const bar = page.locator('.map-card .map-bar');
  const speed = bar.locator('lx-period-player .speed');
  await speed.waitFor();
  const card = (await bar.boundingBox())!;
  const box = (await speed.boundingBox())!;
  expect(box.x + box.width).toBeLessThanOrEqual(card.x + card.width);
});
