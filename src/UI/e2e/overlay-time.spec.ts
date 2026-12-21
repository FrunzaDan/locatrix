import { expect, formatted, mapReady, param, published, test } from './fixtures';
import { audit } from './axe';
import type { Page } from '@playwright/test';

// Overlays by year (ADR-0045): NASA FIRMS fire detections, one year at a time: the latest from the GeoJSON file, which
// holds that year only, any other from vector tiles. Expected years come from the published catalog, never from literals.

const ID = 'ro-firms-fire-detections';
const panel = (page: Page) => page.locator('.layers');
const control = (page: Page) => panel(page).locator('lx-overlay-time');
const yearSelect = (page: Page) => control(page).getByRole('combobox', { name: 'Year shown' });
const toggle = (page: Page, title: string) =>
  panel(page).locator('mat-slide-toggle').filter({ hasText: title }).getByRole('switch');

/** The overlay's years from its period "2001–2025", latest first. */
function years(): string[] {
  const [from, to] = published.overlay(ID).period.split('–').map(Number);
  return Array.from({ length: to - from + 1 }, (_, i) => String(to - i));
}

test('switches the fire detections on at their latest year, drawn from the file, and steps a year back to the tiles with the keyboard', async ({
  page,
}) => {
  const overlay = published.overlay(ID);
  const [latest, before] = years();
  const requests: string[] = [];
  page.on('request', (r) => r.url().includes(`/overlays/${ID}/`) && requests.push(r.url()));

  await page.goto('gods-eye?layer=none');
  await mapReady(page);
  await toggle(page, overlay.title).click();
  await expect(yearSelect(page)).toContainText(latest);
  expect(overlay.filePeriod).toBe(latest);
  // The file holds the latest year whole: it is read, counted and listed; the tiles are not read.
  await expect(panel(page)).toContainText(
    `${latest} · ${formatted(overlay.fileFeatureCount!, 0)} in this year`,
  );
  await expect.poll(() => param(page, 'overlays')).toBe(ID);
  expect(param(page, 'otime')).toBeNull();
  const read = (file: string) => requests.filter((r) => r.endsWith(file)).length;
  expect(read('.geojson')).toBe(1);
  expect(read('tiles.pmtiles')).toBe(0);

  // The player's keys: focus a step button, ← steps one year back.
  await control(page).getByRole('button', { name: 'Previous period' }).focus();
  await page.keyboard.press('ArrowLeft');
  await expect.poll(() => param(page, 'otime')).toBe(`${ID}:${before}`);
  await expect(yearSelect(page)).toContainText(before);
  await expect(panel(page)).toContainText(`${before} of ${overlay.period}`);
  // Another year comes from the tiles.
  await expect.poll(() => read('tiles.pmtiles')).toBeGreaterThan(0);
  expect(read('.geojson')).toBe(1);
  await audit(page);
});

test('opens an otime link on its year and chooses another from the select', async ({ page }) => {
  const overlay = published.overlay(ID);
  const all = years();
  const linked = all[Math.min(6, all.length - 1)];
  const chosen = all[all.length - 1];
  const files: string[] = [];
  page.on('request', (r) => r.url().endsWith(`/${ID}/features.geojson`) && files.push(r.url()));

  await page.goto(`gods-eye?layer=none&overlays=${ID}&otime=${ID}:${linked}`);
  await mapReady(page);
  await expect(yearSelect(page)).toContainText(linked);
  await expect(panel(page)).toContainText(`${linked} of ${overlay.period}`);

  await yearSelect(page).click();
  await page.getByRole('option', { name: chosen, exact: true }).click();
  await expect.poll(() => param(page, 'otime')).toBe(`${ID}:${chosen}`);
  await expect(panel(page)).toContainText(`${chosen} of ${overlay.period}`);
  // Neither year is the file's: it was not read.
  expect(files).toEqual([]);
  // Back to the latest year: the default leaves otime out of the link, and the file is drawn.
  await yearSelect(page).click();
  await page.getByRole('option', { name: all[0], exact: true }).click();
  await expect.poll(() => param(page, 'otime')).toBeNull();
  await expect(panel(page)).toContainText(
    `${all[0]} · ${formatted(overlay.fileFeatureCount!, 0)} in this year`,
  );
  expect(files.length).toBe(1);
});
