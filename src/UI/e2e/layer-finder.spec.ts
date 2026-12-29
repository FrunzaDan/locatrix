import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { audit } from './axe';
import { expect, mapReady, param, published, test } from './fixtures';

// God's Eye's layer finder (ADR-0117). Names come from the built catalog and country content.

interface SetFigure {
  id: string;
  label: { en: string };
  layers?: string[];
  scheduled?: string[];
  live?: string[];
}

const content = () =>
  JSON.parse(
    readFileSync(
      join(__dirname, '..', 'dist', 'locatrix-web', 'browser', 'data', 'content', 'RO.json'),
      'utf8',
    ),
  ) as { views: { id: string; figures: SetFigure[] }[] };

const sets = () => content().views.find((v) => v.id === 'layer-sets')!.figures;
const panel = (page: Page) => page.locator('.layers');
const finder = (page: Page) => panel(page).locator('lx-gods-eye-layer-finder');
const field = (page: Page) => finder(page).locator('input');
const results = (page: Page) => finder(page).getByTestId('finder-result');
const overlaysOn = (page: Page) =>
  (param(page, 'overlays') ?? '').split(',').filter(Boolean).sort();
const listSwitch = (page: Page, title: string) =>
  panel(page)
    .locator('lx-gods-eye-overlay-list mat-slide-toggle')
    .filter({ hasText: title })
    .getByRole('switch');
const fold = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();

async function open(page: Page, url = 'gods-eye') {
  await page.goto(url);
  await mapReady(page);
  await expect(field(page)).toBeVisible();
}

test('finds a layer with a typo and by one of its kinds', async ({ page }) => {
  await open(page);
  const hospitals = published.overlay('ro-osm-hospitals-points');
  await field(page).fill('hosptials');
  await expect(results(page).filter({ hasText: hospitals.title })).toHaveCount(1);
  await expect(panel(page).locator('lx-gods-eye-overlay-list')).toHaveCount(0);

  const stops = published.overlay('ro-osm-transport-stops-points');
  await field(page).fill('tram stop');
  await expect(results(page).first()).toContainText(stops.title);
  await expect(results(page).first()).toContainText('Has: Tram stop');
  await expect(finder(page).getByRole('status')).toContainText('found');

  await results(page).first().getByRole('switch').click();
  await expect.poll(() => overlaysOn(page)).toEqual([stops.id]);

  await field(page).press('Escape');
  await expect(field(page)).toHaveValue('');
  await expect(listSwitch(page, stops.title)).toBeChecked();
});

test('finds a Romanian name typed without diacritics', async ({ page }) => {
  const texts = published.texts('ro');
  const overlay = published
    .catalog()
    .overlays!.find((o) => fold(texts[o.title] ?? '') !== (texts[o.title] ?? '').toLowerCase())!;
  const title = texts[overlay.title];
  await open(page, '../ro/gods-eye');
  await field(page).fill(fold(title));
  await expect(results(page).first()).toContainText(title);
});

test('switches a set on and off, keeping the layer the reader had', async ({ page }) => {
  const set = sets().find((s) => !s.scheduled && !s.live)!;
  const other = published.catalog().overlays!.find((o) => !set.layers!.includes(o.id))!;
  await open(page, `gods-eye?overlays=${other.id}`);
  await finder(page).locator('summary').click();
  const button = finder(page).locator(`button[data-set="${set.id}"]`);
  await expect(button).toContainText(set.label.en);

  await button.click();
  await expect(button).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => overlaysOn(page)).toEqual([...set.layers!, other.id].sort());

  await button.click();
  await expect(button).toHaveAttribute('aria-pressed', 'false');
  await expect.poll(() => overlaysOn(page)).toEqual([other.id]);
});

test('switches timetables and live layers of a set too', async ({ page }) => {
  await open(page);
  await finder(page).locator('summary').click();
  const trains = sets().find((s) => s.scheduled?.includes('trains'))!;
  await finder(page).locator(`button[data-set="${trains.id}"]`).click();
  await expect.poll(() => param(page, 'trains')).toBe('1');
  await expect.poll(() => param(page, 'transit')).toBe('1');
  await finder(page).locator(`button[data-set="${trains.id}"]`).click();
  await expect.poll(() => param(page, 'trains')).toBeNull();
  await expect.poll(() => param(page, 'transit')).toBeNull();

  const live = sets().find((s) => s.live)!;
  await finder(page).locator(`button[data-set="${live.id}"]`).click();
  await expect.poll(() => param(page, 'live')).toBe(live.live!.join(','));
});

test('keeps the layers switched on by hand across a reload, not those of a link', async ({
  page,
}) => {
  const [first, second] = published.catalog().overlays!;
  await open(page, `gods-eye?overlays=${second.id}`);
  await expect(finder(page).locator('details.recent')).toHaveCount(0);
  await listSwitch(page, first.title).click();
  await expect.poll(() => overlaysOn(page)).toContain(first.id);

  await open(page);
  await finder(page).locator('details.recent summary').click();
  const recent = finder(page).getByTestId('finder-recent');
  await expect(recent).toHaveCount(1);
  await expect(recent).toContainText(first.title);
  // Switched on there, the row stays, with the focus on its switch.
  await recent.getByRole('switch').press('Space');
  await expect(recent.getByRole('switch')).toBeChecked();
  await expect(recent.getByRole('switch')).toBeFocused();
  await finder(page).getByRole('button', { name: 'Clear this list' }).click();
  await expect(finder(page).locator('details.recent')).toHaveCount(0);
  await expect(field(page)).toBeFocused();
});

test('works by keyboard alone and passes axe', async ({ page }) => {
  await open(page);
  const rivers = published.overlay('ro-rivers');
  await field(page).focus();
  await page.keyboard.type(rivers.title);
  await expect(results(page).first()).toContainText(rivers.title);
  await page.keyboard.press('Tab');
  // The field's own clear button, where the browser gives one, comes before the first result.
  if (
    !(await results(page)
      .first()
      .getByRole('switch')
      .evaluate((el) => el.matches(':focus')))
  ) {
    await page.keyboard.press('Tab');
  }
  await expect(results(page).first().getByRole('switch')).toBeFocused();
  await page.keyboard.press('Space');
  await expect.poll(() => overlaysOn(page)).toEqual([rivers.id]);
  await audit(page, finder(page));

  await field(page).focus();
  await page.keyboard.press('Escape');
  await expect(field(page)).toHaveValue('');
  await page.keyboard.press('Tab');
  await expect(finder(page).locator('summary').first()).toBeFocused();
  await page.keyboard.press('Enter');
  // The body unfolds: its buttons are focusable once shown.
  await expect(finder(page).locator('button.set').first()).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(finder(page).locator('button.set').first()).toBeFocused();
  await audit(page, panel(page));
});

test('is compact on a phone, dark, with the overlay list still in reach', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('gods-eye');
  await mapReady(page);
  if (!(await field(page).isVisible())) {
    await page
      .getByRole('button', { name: /layers/i })
      .first()
      .click();
  }
  await expect(field(page)).toBeVisible();
  const box = (await finder(page).boundingBox())!;
  expect(box.height).toBeLessThan(200);
  expect(box.width).toBeLessThanOrEqual(390);
  await finder(page).locator('summary').first().click();
  await audit(page, finder(page));
});
