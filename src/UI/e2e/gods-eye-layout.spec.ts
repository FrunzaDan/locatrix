import { Locator, Page } from '@playwright/test';
import { expect, test } from './fixtures';

// How God's Eye's panels share the map with it on a phone and on a laptop, and value tables on a phone.

const GDP = 'ro-gdp-nuts3/gdp_per_inhabitant';

async function box(locator: Locator) {
  await expect(locator).toBeVisible();
  return (await locator.boundingBox())!;
}

/** Waits until the panels have stopped sliding in. */
async function settled(page: Page): Promise<void> {
  await page.waitForFunction(() =>
    document.getAnimations().every((a) => a.playState !== 'running' || a.effect === null),
  );
}

test('on a phone the legend is a button until asked for, and opens clear of the timeline', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await page.goto(`gods-eye?layer=${GDP}`);
  const button = page.getByRole('button', { name: 'Legend' });
  await expect(button).toHaveAttribute('aria-expanded', 'false');
  await expect(page.locator('lx-map-legend')).toHaveCount(0);
  await button.click();
  const legend = page.locator('#gods-eye-legend');
  await expect(legend).toContainText('GDP per inhabitant');
  const opened = await box(legend);
  const bar = await box(page.locator('lx-gods-eye-timeline .bar'));
  expect(opened.y + opened.height).toBeLessThanOrEqual(bar.y);
  await button.click();
  await expect(legend).toHaveCount(0);
});

test('on a laptop the details open under the table and leave the map its own column', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 768 });
  await page.goto(`gods-eye?layer=${GDP}&table=1&place=RO113`);
  const dossier = page.getByRole('complementary', { name: 'Place details' });
  await expect(dossier).toContainText('Cluj');
  for (const width of [1280, 1024]) {
    await page.setViewportSize({ width, height: 768 });
    await settled(page);
    await expect(async () => {
      const table = await box(page.locator('.table-panel'));
      const details = await box(dossier);
      const map = await box(page.locator('lx-choropleth-map'));
      expect(details.y).toBeGreaterThanOrEqual(table.y + table.height);
      expect(details.x).toBeCloseTo(table.x, 0);
      expect(map.x + map.width - (table.x + table.width)).toBeGreaterThan(340);
    }, `at ${width} px`).toPass({ timeout: 10_000 });
  }
  // Both can be closed, and the table then has the height to itself.
  await page.getByRole('button', { name: 'Close details' }).click();
  await page.getByRole('button', { name: 'In view' }).or(page.locator('#view-summary')).waitFor();
  await page.getByRole('button', { name: 'Close the table' }).click();
  await expect(page.locator('.table-panel')).toHaveCount(0);
});

test('on a phone a value table shows its values and breaks no flag inside a word', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto('explore?dataset=ro-gdp-nuts3&indicator=gdp_per_inhabitant');
  const table = page.locator('lx-geo-value-table');
  const flag = table.locator('lx-value-flag').first();
  await flag.scrollIntoViewIfNeeded();
  // "provisional" is one line high: its words are never cut in two.
  const lines = await flag.evaluate((el) => {
    // The last text in the flag: before it stands "Flag:", for screen readers only.
    const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let text: Node = el;
    while (walk.nextNode()) {
      text = walk.currentNode.textContent!.trim() ? walk.currentNode : text;
    }
    const range = document.createRange();
    range.selectNodeContents(text);
    return {
      words: text.textContent!.trim().split(/\s+/).length,
      rows: new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size,
    };
  });
  expect(lines.rows).toBeLessThanOrEqual(lines.words);
  const scroll = await box(table.locator('.table-scroll'));
  const value = await box(table.locator('td.num').first());
  expect(value.x + value.width).toBeLessThanOrEqual(scroll.x + scroll.width);
});
