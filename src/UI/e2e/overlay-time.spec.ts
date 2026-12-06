import { expect, mapReady, param, published, test } from './fixtures';
import { audit } from './axe';
import type { Page } from '@playwright/test';

// Overlays by year (ADR-0045): NASA FIRMS fire detections, drawn from vector tiles, one year at a time. Expected years
// come from the published catalog (the overlay's period), never from literals.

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

test('switches the fire detections on at their latest year, drawn from tiles, and steps a year back with the keyboard', async ({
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
  await expect(panel(page)).toContainText(`${latest} of ${overlay.period}`);
  await expect.poll(() => param(page, 'overlays')).toBe(ID);
  expect(param(page, 'otime')).toBeNull();
  // A tiled layer: its tiles are read, its GeoJSON (the latest year only) never.
  await expect.poll(() => requests.some((r) => r.endsWith('tiles.pmtiles'))).toBe(true);
  expect(requests.some((r) => r.endsWith('.geojson'))).toBe(false);

  // The player's keys: focus a step button, ← steps one year back.
  await control(page).getByRole('button', { name: 'Previous period' }).focus();
  await page.keyboard.press('ArrowLeft');
  await expect.poll(() => param(page, 'otime')).toBe(`${ID}:${before}`);
  await expect(yearSelect(page)).toContainText(before);
  await expect(panel(page)).toContainText(`${before} of ${overlay.period}`);
  await audit(page);
});

test('opens an otime link on its year and chooses another from the select', async ({ page }) => {
  const overlay = published.overlay(ID);
  const all = years();
  const linked = all[Math.min(6, all.length - 1)];
  const chosen = all[all.length - 1];

  await page.goto(`gods-eye?layer=none&overlays=${ID}&otime=${ID}:${linked}`);
  await mapReady(page);
  await expect(yearSelect(page)).toContainText(linked);
  await expect(panel(page)).toContainText(`${linked} of ${overlay.period}`);

  await yearSelect(page).click();
  await page.getByRole('option', { name: chosen, exact: true }).click();
  await expect.poll(() => param(page, 'otime')).toBe(`${ID}:${chosen}`);
  await expect(panel(page)).toContainText(`${chosen} of ${overlay.period}`);
  // Back to the latest year: the default leaves otime out of the link.
  await yearSelect(page).click();
  await page.getByRole('option', { name: all[0], exact: true }).click();
  await expect.poll(() => param(page, 'otime')).toBeNull();
});
