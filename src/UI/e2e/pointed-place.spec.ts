import type { Locator, Page } from '@playwright/test';
import { audit } from './axe';
import { expect, mapReady, openPlaceTab, published, test } from './fixtures';

// The place the reader points at is lit in every view of the page (ADR-0123): maps, charts, tables and lists.

const giurgiu = () => published.entity('nuts3', 'Giurgiu').id;

/** Sweeps the pointer over a map or chart until `lit` shows, as it may still be drawing; says whether it did. */
async function sweep(page: Page, drawing: Locator, lit: Locator) {
  await drawing.scrollIntoViewIfNeeded();
  const box = (await drawing.boundingBox())!;
  await expect(async () => {
    for (let y = 0.95; y > 0.1; y -= 0.05) {
      for (let x = 0.1; x < 0.95; x += 0.025) {
        await page.mouse.move(box.x + box.width * x, box.y + box.height * y);
        if ((await lit.count()) > 0) {
          return;
        }
      }
    }
    throw new Error('Nothing under the pointer lights the other view');
  }).toPass({ timeout: 40_000 });
}

test('a place’s Overview: a neighbour rings its dot in the strip, and the map lights the strip', async ({
  page,
}) => {
  await page.goto(`places/${giurgiu()}`);
  const strip = page.getByTestId('place-distribution');
  const bars = page.locator('lx-place-neighbour-bars li.bar-row');
  await expect(strip.locator('svg.strip')).toBeVisible({ timeout: 20_000 });
  const ring = strip.locator('circle.pointed');
  await bars.first().hover();
  await expect(bars.first()).toHaveClass(/lx-pointed/);
  await expect(ring).toHaveCount(1);
  const name = (await bars.first().locator('.bar-name').textContent())!.trim();
  await expect(strip.locator('.tip')).toContainText(name);
  await page.mouse.move(0, 0);
  await expect(ring).toHaveCount(0);

  // From the keyboard too.
  await bars.first().getByRole('link').first().focus();
  await expect(ring).toHaveCount(1);
  await audit(page, page.locator('lx-place-neighbour-bars'), strip);
  await page.evaluate(() => (document.activeElement as HTMLElement).blur());
  await expect(ring).toHaveCount(0);

  await sweep(page, page.locator('lx-place-overview-map canvas').first(), ring);
});

test('God’s Eye: the place under the pointer is lit in the table', async ({ page }) => {
  await page.goto('gods-eye?layer=ro-gdp-nuts3/gdp_per_inhabitant&table=1');
  await mapReady(page);
  const table = page.locator('.table-panel lx-geo-value-table');
  const rows = table.locator('tbody tr');
  await expect(rows.first()).toBeVisible();
  await rows.first().hover();
  await expect(rows.first()).toHaveClass(/lx-pointed/);
  await page.mouse.move(0, 0);
  await expect(table.locator('.lx-pointed')).toHaveCount(0);
  await sweep(page, page.locator('canvas.maplibregl-canvas').first(), table.locator('.lx-pointed'));
});

test('the small maps of a county show the same place in each, with its value there', async ({
  page,
}) => {
  await page.goto(`places/${giurgiu()}`);
  await openPlaceTab(page, 'around');
  const load = page.locator('lx-place-inside-maps button.show');
  const maps = page.locator('lx-place-inside-maps lx-small-map');
  await expect(load.or(maps.first())).toBeVisible({ timeout: 20_000 });
  if (await load.isVisible()) {
    await load.click();
  }
  await expect(maps.nth(1)).toBeVisible({ timeout: 30_000 });
  await expect(maps.first().locator('path.place').first()).toBeVisible();
  const link = maps.first().locator('a[data-feature]').first();
  const name = (await link.textContent())!.split(':')[0].trim();
  await link.focus();
  const count = await maps.count();
  await expect(page.locator('lx-place-inside-maps .tip-name')).toHaveText(
    Array.from({ length: count }, () => name),
  );
});

test('Analytics: a row against the trend is outlined, and the chart answers its place', async ({
  page,
}) => {
  await page.goto(
    'analytics?tab=correlation&x=ro-gdp-nuts3/gdp_per_inhabitant&y=ro-registered-unemployment/unemployment_rate&level=nuts3',
  );
  await page.getByText('Above or below the trend').click({ timeout: 20_000 });
  const row = page.locator('lx-correlation-residuals tbody tr').first();
  await row.hover();
  await expect(row).toHaveClass(/lx-pointed/);
  const chart = page.locator('lx-scatter-chart canvas').first();
  await page.mouse.move(0, 0);
  await expect(row).not.toHaveClass(/lx-pointed/);
  // A dot of the chart lights its row.
  await sweep(page, chart, page.locator('lx-correlation-residuals tr.lx-pointed'));
});
