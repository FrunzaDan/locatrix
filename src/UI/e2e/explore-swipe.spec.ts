import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { audit } from './axe';
import { expect, mapReady, param, published, test } from './fixtures';

// The swipe map in Explore (UX wave 6, ADR-0080): a second map under a divider compares an earlier period (one colour
// scale over both) or another indicator; the divider is a keyboard slider; the comparison is in the address.

const DATA_DIR = join(__dirname, '..', 'dist', 'locatrix-web', 'browser', 'data');

/** A dataset published per year at county level, and one of its indicators (as the period player's spec uses). */
const DATASET = process.env['E2E_PLAY_DATASET'] ?? 'ro-dwelling-stock';
const INDICATOR = process.env['E2E_PLAY_INDICATOR'] ?? 'dwellings_stock';

/** The indicator's county periods, oldest first, as the manifest lists them. */
function periods(): string[] {
  const manifest = JSON.parse(
    readFileSync(join(DATA_DIR, published.dataset(DATASET).observationsPath), 'utf8'),
  ) as { coverage: Record<string, Record<string, string[]>> };
  return manifest.coverage[INDICATOR]['nuts3'];
}

test('compares the earliest period beside the latest, moves the divider by keyboard, and reopens from its link', async ({
  page,
}) => {
  const all = periods();
  const [earliest, latest] = [all[0], all[all.length - 1]];
  const years: string[] = [];
  page.on('request', (r) => {
    const year = new RegExp(`${DATASET}/years/(\\d{4})\\.json`).exec(r.url())?.[1];
    if (year) {
      years.push(year);
    }
  });
  await page.goto(`explore?dataset=${DATASET}&indicator=${INDICATOR}&period=${latest}`);
  await mapReady(page);

  const card = page.locator('.map-card');
  await card.getByRole('button', { name: 'Split map', exact: true }).click();
  await expect(card.getByRole('button', { name: 'Split map', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(card.locator('canvas.maplibregl-canvas')).toHaveCount(2);
  await expect.poll(() => param(page, 'swipe')).toBe(earliest);
  await expect(card.locator('.pill.left')).toContainText(earliest);
  await expect(card.locator('.pill.right')).toContainText(latest);
  await expect(card.locator('lx-explore-swipe-bar lx-map-legend')).toContainText(
    'one colour scale for both',
  );
  // Only the years shown are loaded (ADR-0009 amendment), and of a dataset with breaks in its series the years between
  // them, where a break may sit (ADR-0106): the bar then says so.
  const breaks = published.dataset(DATASET).flags?.some((f) => f.seriesBreak) ?? false;
  const needed = breaks ? all : [earliest, latest];
  await expect
    .poll(() => [...new Set(years)].sort())
    .toEqual([...new Set(needed.map((p) => p.slice(0, 4)))].sort());
  await expect(card.locator('lx-explore-swipe-bar .broken')).toHaveCount(breaks ? 1 : 0);

  const divider = card.getByRole('slider', { name: 'Divider between the two maps' });
  await expect(divider).toHaveAttribute('aria-valuenow', '50');
  await divider.focus();
  await page.keyboard.press('PageUp');
  await page.keyboard.press('ArrowRight');
  await expect(divider).toHaveAttribute('aria-valuenow', '61');
  await expect.poll(() => param(page, 'split')).toBe('61');
  await page.keyboard.press('Home');
  await expect.poll(() => param(page, 'split')).toBe('0');
  await page.keyboard.press('End');
  await expect.poll(() => param(page, 'split')).toBe('100');
  await page.keyboard.press('PageDown');
  await expect.poll(() => param(page, 'split')).toBe('90');

  // The address reopens the same comparison.
  const link = page.url();
  await page.goto('about');
  await page.goto(link);
  await mapReady(page);
  await expect(card.locator('canvas.maplibregl-canvas')).toHaveCount(2);
  await expect(divider).toHaveAttribute('aria-valuenow', '90');
  await expect(card.locator('lx-link-notice')).toHaveCount(0);

  await audit(page, card);

  // Stopping removes the second map and the comparison from the address.
  await card.getByRole('button', { name: 'Close split map' }).click();
  await expect(card.locator('canvas.maplibregl-canvas')).toHaveCount(1);
  await expect.poll(() => param(page, 'swipe')).toBeNull();
  expect(param(page, 'split')).toBeNull();
});

test('compares two indicators of the same period, each with its own legend and sources', async ({
  page,
}) => {
  await page.goto(`explore?dataset=${DATASET}&indicator=${INDICATOR}`);
  await mapReady(page);
  const card = page.locator('.map-card');
  await card.getByRole('button', { name: 'Split map', exact: true }).click();
  await card.getByRole('radio', { name: 'Two indicators' }).click();
  await expect.poll(() => param(page, 'swipe')).toMatch(/^[\w-]+\.\w+$/);
  const legends = card.locator('lx-explore-swipe-bar lx-map-legend');
  await expect(legends).toHaveCount(2);
  await expect(card.locator('.pill.left')).not.toBeEmpty();
  await audit(page, card);
});

test('the hover card of either map shows whole over the divider, wherever it stands', async ({
  page,
}) => {
  for (const split of [50, 80, 20]) {
    await page.goto(
      `explore?dataset=${DATASET}&indicator=${INDICATOR}&swipe=${periods()[0]}&split=${split}`,
    );
    await mapReady(page);
    const canvases = page.locator('.map-card canvas.maplibregl-canvas');
    await expect(canvases).toHaveCount(2);
    for (const index of [0, 1]) {
      await canvases.nth(index).focus();
      await page.keyboard.press('+');
      const card = page.locator('.lx-map-popup');
      await expect(card).toHaveCount(1);
      await expect(card.locator('.lx-hover-card')).toBeVisible();
      // On top at both its ends: nothing covers it and no clip cuts it (it takes no pointer, so let it for the check).
      await expect
        .poll(() =>
          card.evaluate((element) => {
            const content = element.querySelector<HTMLElement>('.maplibregl-popup-content')!;
            content.style.pointerEvents = 'auto';
            const box = content.getBoundingClientRect();
            const y = box.top + box.height / 2;
            const seen = [box.left + 6, box.left + box.width / 2, box.right - 6].map((x) =>
              content.contains(document.elementFromPoint(x, y)),
            );
            content.style.pointerEvents = '';
            return seen;
          }),
        )
        .toEqual([true, true, true]);
    }
  }
});
