import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { audit } from './axe';
import { expect, mapReady, published, test } from './fixtures';

// Top and bottom in Explore (idea 7, 2026-12-10): the five highest and five lowest ranked counties as bars linking to
// their pages; stepping to another period says how many ranks each moved since the period shown before.

const DATA_DIR = join(__dirname, '..', 'dist', 'locatrix-web', 'browser', 'data');
const DATASET = process.env['E2E_PLAY_DATASET'] ?? 'ro-dwelling-stock';
const INDICATOR = process.env['E2E_PLAY_INDICATOR'] ?? 'dwellings_stock';

function periods(): string[] {
  const manifest = JSON.parse(
    readFileSync(join(DATA_DIR, published.dataset(DATASET).observationsPath), 'utf8'),
  ) as { coverage: Record<string, Record<string, string[]>> };
  return manifest.coverage[INDICATOR]['nuts3'];
}

test('lists the top and bottom counties, links to them, and says who moved after a period step', async ({
  page,
}) => {
  const all = periods();
  const latest = all[all.length - 1];
  const before = all[all.length - 2];
  await page.goto(`explore?dataset=${DATASET}&indicator=${INDICATOR}&period=${before}`);
  await mapReady(page);

  const race = page.getByRole('region', { name: 'Top and bottom' });
  await expect(race).toBeVisible();
  const lists = race.locator('ol');
  await expect(lists).toHaveCount(2);
  await expect(lists.nth(0).locator('li')).toHaveCount(5);
  await expect(lists.nth(1).locator('li')).toHaveCount(5);
  await expect(race.locator('.move')).toHaveCount(0);

  await page.getByRole('button', { name: 'Next period' }).first().click();
  await expect(race).toContainText(`arrows show ranks moved since ${before}`);
  await expect(race.locator('.move').first()).toBeVisible();
  await expect(race).toContainText(latest);

  await audit(page, race);

  const first = lists.nth(0).locator('a').first();
  const name = (await first.textContent())?.trim() ?? '';
  await first.click();
  await expect(page).toHaveURL(/\/places\//);
  await expect(page.getByRole('heading', { level: 1 })).toContainText(name);
});
