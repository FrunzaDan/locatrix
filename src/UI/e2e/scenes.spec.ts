import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { audit } from './axe';
import { expect, mapReady, param, test, zoomOf } from './fixtures';

// God's Eye scenes (ADR-0043): every scene of the published catalog opens with its layers and banner; leaving it or
// changing a layer clears it; its scatter opens Analytics → Correlation with the same x and y.

interface Indicator {
  datasetId: string;
  indicatorId: string;
  period?: string;
}
interface Scene {
  id: string;
  title: string;
  question: string;
  lookFor: string;
  caveats: string[];
  view: {
    level: string;
    fill: Indicator;
    compare?: Indicator;
    overlays?: string[];
    measures?: { overlayId: string; property: string }[];
  };
  scatter?: { x: Indicator; y: Indicator; level: string };
}

/** The scenes as published (the expectations come from the data, never from literals). */
const scenes: Scene[] =
  (
    JSON.parse(
      readFileSync(
        join(__dirname, '..', 'dist', 'locatrix-web', 'browser', 'data', 'catalog.json'),
        'utf8',
      ),
    ) as { scenes?: Scene[] }
  ).scenes ?? [];

const overlayTitle = (id: string): string =>
  (
    JSON.parse(
      readFileSync(
        join(__dirname, '..', 'dist', 'locatrix-web', 'browser', 'data', 'catalog.json'),
        'utf8',
      ),
    ) as { overlays: { id: string; title: string }[] }
  ).overlays.find((o) => o.id === id)!.title;
const key = (i: Indicator) => `${i.datasetId}/${i.indicatorId}`;
const panel = (page: Page) => page.locator('.layers');
const banner = (page: Page) => page.getByTestId('scene-banner');
const card = (page: Page, scene: Scene) => panel(page).getByRole('button', { name: scene.title });

test('the catalog publishes scenes', () => {
  expect(scenes.length).toBeGreaterThan(0);
});

for (const scene of scenes) {
  test(`scene "${scene.id}" opens with its fill, overlays and banner`, async ({ page }) => {
    await page.goto('gods-eye');
    await mapReady(page);
    await card(page, scene).click();

    await expect.poll(() => param(page, 'scene')).toBe(scene.id);
    expect(param(page, 'layer')).toBe(key(scene.view.fill));
    if (scene.view.fill.period) {
      expect(param(page, 'period')).toBe(scene.view.fill.period);
    }
    expect(param(page, 'compare')).toBe(scene.view.compare ? key(scene.view.compare) : null);
    const overlays = scene.view.overlays ?? [];
    expect(param(page, 'overlays')).toBe(overlays.length > 0 ? overlays.join(',') : null);
    for (const m of scene.view.measures ?? []) {
      expect(param(page, 'measures')).toContain(`${m.overlayId}:${m.property}`);
    }
    await expect(banner(page)).toContainText(scene.title);
    await expect(banner(page)).toContainText(scene.question);
    // A scene drawn by municipality frames the map at the zoom that fills municipalities.
    if (scene.view.level === 'lau') {
      await expect.poll(() => zoomOf(page)).toBeGreaterThanOrEqual(8);
    }
    await expect(panel(page).locator('lx-map-legend, lx-bivariate-legend').first()).toBeVisible();

    await banner(page).getByRole('button', { name: 'What to look for and caveats' }).click();
    await expect(banner(page)).toContainText(scene.lookFor);
    for (const caveat of scene.caveats) {
      await expect(banner(page)).toContainText(caveat);
    }

    await banner(page).getByRole('button', { name: 'Leave scene' }).click();
    await expect.poll(() => param(page, 'scene')).toBeNull();
    await expect(banner(page)).toHaveCount(0);
    expect(param(page, 'layer')).toBe(key(scene.view.fill));
  });
}

test('changing a layer leaves the scene', async ({ page }) => {
  const scene = scenes.find((s) => (s.view.overlays ?? []).length > 0)!;
  await page.goto('gods-eye');
  await mapReady(page);
  await card(page, scene).click();
  await expect(banner(page)).toBeVisible();
  await expect.poll(() => param(page, 'scene')).toBe(scene.id);

  // Switch the scene's first overlay off.
  const first = scene.view.overlays![0];
  const title = overlayTitle(first);
  await panel(page)
    .locator('mat-slide-toggle')
    .filter({ hasText: title })
    .getByRole('switch')
    .click();
  await expect.poll(() => param(page, 'scene')).toBeNull();
  await expect(banner(page)).toHaveCount(0);
  expect(param(page, 'overlays') ?? '').not.toContain(first);
});

test('the scatter link opens Analytics → Correlation with the scene’s x and y', async ({
  page,
}) => {
  const scene = scenes.find((s) => s.scatter)!;
  const scatter = scene.scatter!;
  await page.goto('gods-eye');
  await mapReady(page);
  await card(page, scene).click();
  await banner(page).getByRole('link', { name: 'Open as a scatter' }).click();

  await expect(page.getByRole('tab', { name: /Correlation \(2D\)/ })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect.poll(() => param(page, 'x')).toBe(key(scatter.x));
  expect(param(page, 'y')).toBe(key(scatter.y));
  expect(param(page, 'level')).toBe(scatter.level);
  if (scatter.x.period) {
    expect(param(page, 'xperiod')).toBe(scatter.x.period);
  }
  if (scatter.y.period) {
    expect(param(page, 'yperiod')).toBe(scatter.y.period);
  }
  await expect(page.getByText('Pearson r', { exact: true })).toBeVisible();
});

test('a scene works from the keyboard and passes axe with its banner open', async ({ page }) => {
  const scene = scenes[0];
  await page.goto('gods-eye');
  await mapReady(page);
  await card(page, scene).focus();
  await page.keyboard.press('Enter');
  await expect(banner(page)).toBeVisible();
  const more = banner(page).getByRole('button', { name: 'What to look for and caveats' });
  await more.focus();
  await page.keyboard.press('Enter');
  await expect(banner(page)).toContainText(scene.lookFor);
  await audit(page);
});
