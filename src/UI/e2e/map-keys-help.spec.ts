import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, mapReady, test } from './fixtures';

// The "Keyboard" control next to each map lists the map's keys (utils/map-keys.ts, ADR-0024) in a non-modal dialog;
// ? on the focused map opens it too, and Escape closes it and returns focus to what opened it.

const keysButton = (page: Page) => page.getByRole('button', { name: 'Keyboard' });
const help = (page: Page) => page.getByRole('dialog', { name: 'Map keys' });

test('Explore: the Keyboard control opens the list of keys; Escape closes it and returns focus', async ({
  page,
}) => {
  await page.goto('explore');
  await mapReady(page);
  const button = keysButton(page);
  await expect(button).toHaveAttribute('aria-expanded', 'false');
  await button.click();

  const dialog = help(page);
  await expect(dialog).toBeVisible();
  await expect(dialog).toBeFocused();
  await expect(button).toHaveAttribute('aria-expanded', 'true');
  await expect(dialog).toContainText('Go to the next place in rank order');
  await expect(dialog).toContainText('Select the place or point at the centre of the map');
  await expect(dialog).not.toContainText('Turn or tilt'); // Explore's map does not rotate

  const result = await new AxeBuilder({ page })
    .include('lx-choropleth-map')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(result.violations.map((v) => v.id)).toEqual([]);

  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(button).toBeFocused();
});

test('Explore: ? on the focused map opens the list; Escape returns to the map', async ({
  page,
}) => {
  await page.goto('explore');
  await mapReady(page);
  const map = page.getByRole('application');
  await expect(map).toHaveAccessibleDescription(/Question mark lists all the keys\./);
  await map.focus();
  await page.keyboard.press('?');
  await expect(help(page)).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(help(page)).toHaveCount(0);
  await expect(map).toBeFocused();
});

test("God's Eye: the list includes turning and tilting, and its close button closes it", async ({
  page,
}) => {
  await page.goto('gods-eye');
  await mapReady(page);
  await keysButton(page).click();
  const dialog = help(page);
  await expect(dialog).toContainText('Turn or tilt the map');
  await dialog.getByRole('button', { name: 'Close the list of keys' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(keysButton(page)).toBeFocused();
});

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Whether two boxes share any area. */
const overlap = (a: Box, b: Box): boolean =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

test('Explore: the key hints of the focused map leave the hover card and the credits clear', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('explore');
  await mapReady(page);
  await page.getByRole('application').focus();
  await page.keyboard.press('ArrowUp');
  const card = page.locator('.lx-map-popup');
  await expect(card).toBeVisible();
  const hints = (await page.locator('lx-choropleth-map .keys').boundingBox())!;
  const over = async (selector: string) =>
    overlap(hints, (await page.locator(selector).boundingBox())!);
  expect(await over('.lx-map-popup .maplibregl-popup-content')).toBe(false);
  // The credits, open when the map appears, fold with the key.
  await expect.poll(() => over('.maplibregl-ctrl-attrib')).toBe(false);
});

test("God's Eye: the key hints fit between the panels, also where those leave little room", async ({
  page,
}) => {
  for (const width of [1440, 1200]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('gods-eye');
    await mapReady(page);
    await page.getByRole('application').focus();
    const keys = page.locator('lx-choropleth-map .keys');
    await expect(keys).toContainText('all keys');
    const hints = (await keys.boundingBox())!;
    for (const panel of ['.panel.layers', 'lx-gods-eye-view-summary .summary']) {
      const box = (await page.locator(panel).boundingBox())!;
      expect(overlap(hints, box), `${panel} at ${width} px`).toBe(false);
    }
  }
  // The two panels stand side by side: no hint shows from behind them.
  await page.setViewportSize({ width: 1024, height: 900 });
  await expect(page.locator('lx-choropleth-map .keys')).toBeHidden();
});
