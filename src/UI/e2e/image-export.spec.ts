import { readFileSync } from 'node:fs';
import type { Download, Locator, Page } from '@playwright/test';
import { expect, mapReady, openPlaceTabOf, published, test } from './fixtures';

// "Download image" (wave 11, roadmap D7): a PNG of a map or chart with a footer drawn into it. The footer's words are
// readable in the button's `data-footer` attribute (a test hook, the same lines the image carries).

const SCHOOLS = 'dataset=ro-school-network&indicator=education_units';
const PNG_SIGNATURE = '89504e470d0a1a0a';

/** Clicks the export button inside `scope` and returns the downloaded PNG's bytes. */
async function downloadImage(page: Page, scope: Locator): Promise<{ file: Buffer; name: string }> {
  const button = scope.getByRole('button', { name: 'Download image' });
  await expect(button).toBeEnabled();
  const [download]: [Download, void] = await Promise.all([
    page.waitForEvent('download'),
    button.click(),
  ]);
  const path = await download.path();
  return { file: readFileSync(path), name: download.suggestedFilename() };
}

function expectPng(file: Buffer): { width: number; height: number } {
  expect(file.length).toBeGreaterThan(0);
  expect(file.subarray(0, 8).toString('hex')).toBe(PNG_SIGNATURE);
  // The IHDR chunk follows the signature: width and height as 32-bit big-endian numbers.
  const size = { width: file.readUInt32BE(16), height: file.readUInt32BE(20) };
  expect(size.width).toBeGreaterThan(0);
  expect(size.height).toBeGreaterThan(0);
  return size;
}

test('downloads Explore’s map as a PNG with the title, legend, sources and disclaimer in its footer', async ({
  page,
}) => {
  await page.goto(`explore?${SCHOOLS}`);
  await mapReady(page);
  const exporter = page.locator('lx-image-export').first();
  await expect(exporter).toHaveAttribute('data-footer', /Legend/);
  const { file, name } = await downloadImage(page, exporter);
  expect(name).toMatch(/\.png$/);
  expectPng(file);

  const footer = (await exporter.getAttribute('data-footer')) ?? '';
  const sources = published.catalog().sources.filter((s) => s.attribution);
  expect(sources.some((s) => footer.includes(s.attribution))).toBe(true);
  expect(footer).toContain('Sources:');
  // The title is the legend's; the last line is the disclaimer's short line.
  const lines = footer.split('\n');
  expect(lines.length).toBeGreaterThanOrEqual(4);
  await expect(page.locator('.maplibregl-ctrl-attrib-inner').first()).toBeAttached();
});

test('downloads a chart of the correlation tab as a PNG with its footer', async ({ page }) => {
  await page.goto('analytics?tab=correlation');
  const panel = page.locator('lx-correlation-panel');
  await expect(
    panel.locator('lx-scatter-chart canvas, lx-scatter-chart svg').first(),
  ).toBeVisible();
  const exporter = panel.locator('lx-image-export').first();
  await expect(exporter).toHaveAttribute('data-footer', /against/);
  const { file, name } = await downloadImage(page, exporter);
  expect(name).toBe('correlation.png');
  const size = expectPng(file);
  // A chart plus its footer: taller than the 360 px chart alone, at twice the pixel ratio.
  expect(size.height).toBeGreaterThan(360 * 2);
  const footer = (await exporter.getAttribute('data-footer')) ?? '';
  expect(footer).toContain('Sources:');
});

test('downloads a place page category card as a PNG', async ({ page }) => {
  test.slow(); // opens every tab of a county's page: 37–46 s alone (2026-12-30), so 60 s fails under load
  const county = published.entity('nuts3', 'Cluj');
  await page.goto(`places/${county.id}`);
  // The first category's card, in its tab (2026-12-09).
  const card = page.locator('section.lx-card.category[aria-labelledby^="place-category-"]').first();
  await openPlaceTabOf(page, card);
  await expect(card.locator('table.values-table').first()).toBeVisible();
  const exporter = card.locator('lx-image-export');
  await expect(exporter).toHaveAttribute('data-footer', new RegExp(`: ${county.name}`));
  const { file, name } = await downloadImage(page, exporter);
  expect(name).toMatch(/\.png$/);
  expectPng(file);
});

test('downloads the 3D chart as a PNG that is not blank', async ({ page }) => {
  await page.goto('analytics?tab=correlation3d');
  const panel = page.locator('lx-correlation-panel');
  await expect(panel.locator('lx-scatter3d-chart canvas')).toBeVisible();
  const { file, name } = await downloadImage(page, panel.locator('lx-image-export'));
  expect(name).toBe('correlation-3d.png');
  expectPng(file);
  // A blank 3D picture compresses to a few hundred bytes; the drawn chart does not.
  expect(file.length).toBeGreaterThan(8000);
});
