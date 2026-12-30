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

async function open(page: Page, url = 'gods-eye') {
  await page.goto(url);
  await mapReady(page);
  await expect(field(page)).toBeVisible();
}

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
