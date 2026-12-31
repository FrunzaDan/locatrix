import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Locator } from '@playwright/test';
import { audit } from './axe';
import { expect, openPlaceTab, placeTab, published, test } from './fixtures';

// "Similar places" (ADR-0147, `peers/<CC>/<level>.json`) on a municipality's page: the places most like it by the traits kept,
// where it stands among them, the way in from Compare and the places that started alike under it. The expected values come from
// the built file; the tests skip themselves while it is not published.

const FILE = join(
  __dirname,
  '..',
  'dist',
  'locatrix-web',
  'browser',
  'data',
  'peers',
  'RO',
  'lau.json',
);

interface Series {
  id: string;
  values: (number | null)[];
}
interface Peers {
  count: number;
  places: string[];
  traits: Series[];
  measures: Series[];
}
const peers = () => JSON.parse(readFileSync(FILE, 'utf8')) as Peers;

/** A municipality with a value of every trait and measure. */
function place(): { id: string; name: string } {
  const { places, traits, measures } = peers();
  const at = places.findIndex((_, i) =>
    [...traits, ...measures].every((s) => s.values[i] !== null),
  );
  return published.entities().find((e) => e.id === places[at])!;
}

const listed = (panel: Locator) =>
  panel
    .locator('[data-testid="place-similar-list"] tbody tr')
    .evaluateAll((rows) => rows.map((r) => r.getAttribute('data-place')!));

test.beforeEach(() => {
  test.skip(!existsSync(FILE), 'No peers file is published');
});

test('a place is set beside the ones most like it, in words; axe passes', async ({ page }) => {
  test.slow();
  const { id, name } = place();
  const { count, places, traits, measures } = peers();
  const asked: string[] = [];
  page.on('request', (r) => {
    if (r.url().includes('/peers/')) {
      asked.push(r.url());
    }
  });
  await page.goto(`places/${id}`);
  await expect(placeTab(page, 'similar').link).toBeAttached();
  expect(asked).toEqual([]);
  const panel = await openPlaceTab(page, 'similar');
  await expect(panel.locator('[data-trait]')).toHaveCount(traits.length);
  const rows = panel.locator('[data-testid="place-similar-list"] tbody tr');
  await expect(rows).toHaveCount(count + 1);
  await expect(rows.first()).toContainText(name);
  expect(asked).toHaveLength(1);

  // Where it stands on the first measure, counted again from the file over the places listed.
  const [first] = measures;
  const value = (placeId: string) => first.values[places.indexOf(placeId)];
  const others = (await listed(panel)).slice(1).map(value);
  const own = value(id)!;
  const lower = others.filter((v) => v !== null && v < own).length;
  const position = panel.locator(`[data-measure="${first.id}"] .position`);
  if (lower > 0 && lower < count) {
    await expect(position).toContainText(`Higher than ${lower} of ${count}`);
  } else {
    await expect(position).toContainText(
      lower === 0 ? /Lower than|The same as/ : 'Higher than all',
    );
  }
  await expect(panel.locator('[data-measure]')).toHaveCount(measures.length);
  await expect(panel.locator('[data-measure] lx-source-chip')).toHaveCount(measures.length);
  await expect(panel.locator('lx-peer-measures')).not.toContainText(/better|worse|score/i);
  await audit(page, panel);
});

test('a trait is left out by keyboard: the address keeps it, the list changes, two stay on', async ({
  page,
}) => {
  const { id } = place();
  const { traits } = peers();
  await page.goto(`places/${id}?tab=similar`);
  const { panel } = placeTab(page, 'similar');
  await expect(panel.locator('[data-place]')).toHaveCount(peers().count + 1);
  const before = await listed(panel);
  const last = traits.at(-1)!.id;
  const kept = traits.slice(0, -1).map((t) => t.id);
  const button = panel.locator(`[data-trait="${last}"]`);
  await button.focus();
  await page.keyboard.press('Space');
  await expect(button).toHaveAttribute('aria-pressed', 'false');
  await expect(button).toBeFocused();
  await expect(page).toHaveURL(new RegExp(`alike=${kept.join('(,|%2C)')}$`));
  expect(await listed(panel)).not.toEqual(before);

  // The next place opens at the same tab, by the same traits.
  const next = panel.locator('[data-place]').nth(1).getByRole('link');
  await next.click();
  await expect(page).toHaveURL(new RegExp(`alike=${kept.join('(,|%2C)')}$`));
  await expect(placeTab(page, 'similar').link).toHaveAttribute('aria-current', 'page');

  await page.goto(`places/${id}?tab=similar&alike=${kept.slice(0, 2).join(',')}`);
  await expect(panel.locator(`[data-trait="${kept[0]}"]`)).toHaveAttribute('aria-disabled', 'true');
});

test('ticked places open beside this one on Compare, which leads back to the tab', async ({
  page,
}) => {
  const { id, name } = place();
  await page.goto(`places/${id}?tab=similar`);
  const { panel } = placeTab(page, 'similar');
  const ticks = panel.locator('.tick');
  await ticks.nth(0).check();
  await ticks.nth(1).check();
  const [, a, b] = await listed(panel);
  await panel.getByTestId('place-similar-compare').click();
  await expect(page).toHaveURL(new RegExp(`/compare\\?places=${id}(,|%2C)${a}(,|%2C)${b}`));
  await expect(page.locator('.place .name')).toHaveCount(3);

  await page.goto('compare');
  const card = page.locator('lx-compare-similar');
  await card.getByTestId('compare-similar-picker').fill(name);
  await audit(page, card);
  await card.locator(`.results button`, { hasText: name }).first().click();
  await expect(page).toHaveURL(/\/places\/[^?]+\?tab=similar$/);
});

test('on a phone the tab stays inside the screen', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`places/${place().id}?tab=similar`);
  const { panel } = placeTab(page, 'similar');
  await expect(panel.locator('[data-measure]').first()).toBeVisible();
  const wide = await panel.evaluate((el) =>
    [...el.querySelectorAll('section, li, p, button, svg, lx-peer-strip')]
      .filter((x) => !x.closest('.table-wrap, .table-scroll'))
      .filter((x) => x.getBoundingClientRect().right > window.innerWidth + 1)
      .map((x) => x.outerHTML.slice(0, 80)),
  );
  expect(wide).toEqual([]);
});

test('the places that started alike are under it, also from an old link', async ({ page }) => {
  const { id } = place();
  for (const address of [`places/${id}?twins=1`, `places/${id}?tab=around&twins=1`]) {
    await page.goto(address);
    await expect(placeTab(page, 'similar').link).toHaveAttribute('aria-current', 'page');
    await expect(placeTab(page, 'similar').panel.getByTestId('place-twins')).toBeInViewport();
  }
  await page.goto(`places/${id}#place-twins-heading`);
  await expect(placeTab(page, 'similar').link).toHaveAttribute('aria-current', 'page');
  const around = await openPlaceTab(page, 'around');
  await expect(around.locator('lx-place-twins')).toHaveCount(0);
});

test('a county has no such tab', async ({ page }) => {
  await page.goto(`places/${published.entity('nuts3', 'Cluj').id}`);
  await expect(placeTab(page, 'around').link).toBeAttached();
  await expect(placeTab(page, 'similar').link).toHaveCount(0);
});
