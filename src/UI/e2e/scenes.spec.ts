import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { audit } from './axe';
import { expect, mapReady, param, test, zoomOf } from './fixtures';

// God's Eye scenes (ADR-0043): every published scene is on published layers; one scene of each kind opens with its
// layers and banner; leaving it or changing a layer clears it; its scatter opens Analytics → Correlation with the same x
// and y.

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
const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

test('the catalog publishes scenes, each on published layers', () => {
  expect(scenes.length).toBeGreaterThan(0);
  const catalog = JSON.parse(
    readFileSync(
      join(__dirname, '..', 'dist', 'locatrix-web', 'browser', 'data', 'catalog.json'),
      'utf8',
    ),
  ) as {
    datasets: {
      id: string;
      periods: string[];
      geoLevels: string[];
      indicators: { id: string }[];
    }[];
    overlays?: { id: string }[];
  };
  for (const scene of scenes) {
    for (const i of [scene.view.fill, ...(scene.view.compare ? [scene.view.compare] : [])]) {
      const dataset = catalog.datasets.find((d) => d.id === i.datasetId);
      expect(dataset, `${scene.id}: ${key(i)}`).toBeDefined();
      expect(
        dataset!.indicators.map((x) => x.id),
        scene.id,
      ).toContain(i.indicatorId);
      expect(dataset!.geoLevels, scene.id).toContain(scene.view.level);
      if (i.period) {
        expect(dataset!.periods, scene.id).toContain(i.period);
      }
    }
    for (const id of [
      ...(scene.view.overlays ?? []),
      ...(scene.view.measures ?? []).map((m) => m.overlayId),
    ]) {
      expect(
        catalog.overlays?.map((o) => o.id),
        scene.id,
      ).toContain(id);
    }
  }
});

/**
 * The scenes opened one by one in the browser: the fewest that together have every kind of layer the published scenes
 * use (compared layer, overlays, measures, a scatter, a fill alone). Every scene's layers are checked above against
 * the catalog (ADR-0072: exhaustive loops leave the browser).
 */
function representatives(all: Scene[]): Scene[] {
  const kinds = (s: Scene) =>
    [
      s.view.compare ? 'compare' : 'fill alone',
      (s.view.overlays ?? []).length > 0 ? 'overlays' : '',
      (s.view.measures ?? []).length > 0 ? 'measures' : '',
      s.scatter ? 'scatter' : '',
      s.view.level,
    ].filter(Boolean);
  const wanted = new Set(all.flatMap(kinds));
  const chosen: Scene[] = [];
  while (wanted.size > 0) {
    const best = all
      .filter((s) => !chosen.includes(s))
      .sort(
        (a, b) =>
          kinds(b).filter((k) => wanted.has(k)).length -
          kinds(a).filter((k) => wanted.has(k)).length,
      )[0];
    chosen.push(best);
    kinds(best).forEach((k) => wanted.delete(k));
  }
  return chosen;
}

for (const scene of representatives(scenes)) {
  test(`scene "${scene.id}" opens with its fill, overlays and banner`, async ({ page }) => {
    await page.goto('gods-eye');
    await mapReady(page);
    // The page writes its default layer into the link once its data loads.
    await expect.poll(() => param(page, 'layer')).not.toBeNull();
    const layerBefore = param(page, 'layer');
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
    // Leaving goes back to the map before the scene (owner, 2026-12-05).
    await expect.poll(() => param(page, 'layer')).toBe(layerBefore);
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

test('"Leave scene" from the keyboard puts the focus on the card of the scene left', async ({
  page,
}) => {
  const scene = scenes[0];
  await page.goto('gods-eye');
  await mapReady(page);
  await card(page, scene).click();
  const leave = banner(page).getByRole('button', { name: 'Leave scene' });
  await leave.focus();
  await page.keyboard.press('Enter');
  await expect.poll(() => param(page, 'scene')).toBeNull();
  await expect(banner(page)).toHaveCount(0);
  // Not the top of the page: the card that opened the scene, which a screen reader reads by its title and question.
  await expect(card(page, scene)).toBeFocused();
  await expect(card(page, scene)).not.toHaveAttribute('aria-current', 'true');
  await expect(card(page, scene)).toHaveAccessibleName(
    new RegExp(`${escaped(scene.title)}\\s*${escaped(scene.question)}`),
  );
});

/** Holds every dataset file back for `ms`, as a slow network does; `settled` once each held one went through. */
async function slowDatasets(page: Page, ms: number): Promise<{ settled: () => boolean }> {
  let held = 0;
  let done = 0;
  await page.route('**/data/datasets/**', async (route) => {
    held++;
    await new Promise((resolve) => setTimeout(resolve, ms));
    await route.continue().catch(() => undefined);
    done++;
  });
  return { settled: () => held > 0 && done === held };
}

test('Back pressed while a scene still loads returns to the view before the scene', async ({
  page,
}) => {
  const scene = scenes[0];
  await page.goto('gods-eye');
  await mapReady(page);
  // The page has settled and written its own link.
  await expect.poll(() => param(page, 'layer')).not.toBeNull();
  const before = param(page, 'layer');
  const slow = await slowDatasets(page, 4000);
  await card(page, scene).click();
  await expect.poll(() => param(page, 'scene')).toBe(scene.id);
  await page.goBack();
  await expect.poll(slow.settled, { timeout: 30_000 }).toBe(true);
  await page.waitForTimeout(1500);
  expect(param(page, 'scene')).toBeNull();
  await expect(banner(page)).toHaveCount(0);
  expect(param(page, 'layer')).toBe(before);
});

test('a second scene opened while the first still loads shows only its own layers', async ({
  page,
}) => {
  test.slow();
  // From the data: a first scene with a compared layer or overlays, a second with neither.
  const first = scenes.find((s) => s.view.compare || (s.view.overlays ?? []).length > 0)!;
  const second = scenes.find(
    (s) => s.id !== first.id && !s.view.compare && (s.view.overlays ?? []).length === 0,
  )!;
  await page.goto('gods-eye');
  await mapReady(page);
  await expect.poll(() => param(page, 'layer')).not.toBeNull();
  const slow = await slowDatasets(page, 6000);
  await card(page, first).click();
  await expect.poll(() => param(page, 'scene')).toBe(first.id);
  // A reader's pace: the first scene's banner is drawn (its data still loading) before the second card is pressed.
  await expect(banner(page)).toContainText(first.title);
  await page.waitForTimeout(1000);
  await card(page, second).click();
  await expect.poll(() => param(page, 'scene')).toBe(second.id);
  await expect.poll(slow.settled, { timeout: 60_000 }).toBe(true);
  await page.waitForTimeout(1500);
  expect(param(page, 'scene')).toBe(second.id);
  await expect(banner(page)).toContainText(second.title);
  expect(param(page, 'layer')).toBe(key(second.view.fill));
  expect(param(page, 'compare')).toBeNull();
  expect(param(page, 'overlays')).toBeNull();
});
