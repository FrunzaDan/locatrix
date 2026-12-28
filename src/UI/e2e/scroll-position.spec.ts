import type { Locator, Page } from '@playwright/test';
import { expect, openPlaceTab, param, published, showPlaceTab, test } from './fixtures';

// A change of query only (a filter, a selected row, a tab) leaves the reader where they are; another page, or a page
// chosen again in the sidebar, starts at its top; Back returns to where the reader was
// (`shell/page-scroll.service.ts`).

const GDP = 'dataset=ro-gdp-nuts3&indicator=gdp_per_inhabitant';
const scrollY = (page: Page) => page.evaluate(() => window.scrollY);

/** Where the readers' line stands in the window: the space above `target`. */
const TOP = 300;
const topOf = (target: Locator) => target.evaluate((el) => el.getBoundingClientRect().top);

/** Puts `target` `TOP` px under the top of the window and waits until the page stands still, scrolled down. */
async function scrollTo(page: Page, target: Locator): Promise<void> {
  await target.waitFor();
  await expect(async () => {
    await target.evaluate(
      (el, top) =>
        window.scrollTo({
          top: window.scrollY + el.getBoundingClientRect().top - top,
          behavior: 'instant',
        }),
      TOP,
    );
    await page.waitForTimeout(300);
    expect(Math.abs((await topOf(target)) - TOP)).toBeLessThan(2);
    expect(await scrollY(page)).toBeGreaterThan(100);
  }).toPass();
}

/**
 * `target` is still where the reader had it. Its place in the window, not the scroll: a chart that opens above it
 * makes the page longer, and the browser scrolls by as much. The router scrolls a frame after the address has
 * changed, so this waits long enough for a jump to show.
 */
async function stays(page: Page, target: Locator): Promise<void> {
  await page.waitForTimeout(400);
  expect(Math.abs((await topOf(target)) - TOP)).toBeLessThan(40);
}

test('a row chosen in the table of Explore does not move the page; the sidebar opens it at its top', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 600 });
  await page.goto(`explore?${GDP}&level=nuts3`);
  const row = page.locator('lx-geo-value-table tbody button.select').nth(5);
  await scrollTo(page, row);
  await row.click();
  await expect(page).toHaveURL(/place=/);
  await stays(page, row);
  await page.locator('lx-sidebar nav a[href$="/explore"]').click();
  await expect.poll(() => scrollY(page)).toBe(0);
});

test('a filter of the datasets on a phone does not move the page', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 500 });
  await page.goto('datasets');
  const chip = page.getByRole('button', { name: /^County/ }).first();
  await scrollTo(page, chip);
  await chip.click();
  await expect(page).toHaveURL(/level=/);
  await stays(page, chip);
});

test('a tab of a place is read from its start, just under the bars', async ({ page }) => {
  await page.goto(`places/${published.entity('nuts3', 'Cluj').id}`);
  await page.locator('[data-testid="place-tabs"]').waitFor();
  await scrollTo(page, page.locator('lx-place-fingerprint'));
  await openPlaceTab(page, 'health');
  await expect
    .poll(() =>
      page.evaluate(() => {
        const bar = document.querySelector('lx-tab-bar')!.getBoundingClientRect();
        const panels = document.querySelector('#place-tab-panels')!.getBoundingClientRect();
        return Math.abs(panels.top - bar.bottom);
      }),
    )
    .toBeLessThan(40);
});

test('Back and Forward between two tabs of a place return to where each was read', async ({
  page,
}) => {
  await page.goto(`places/${published.entity('nuts3', 'Cluj').id}`);
  await page.locator('[data-testid="place-tabs"]').waitFor();
  const read = page.locator('lx-place-fingerprint');
  await scrollTo(page, read);
  const left = await scrollY(page);
  // On a wide window the tab stands under its theme, whose name opens the theme's first tab: two steps, so two Backs.
  await showPlaceTab(page, 'health');
  await expect.poll(() => param(page, 'tab')).not.toBeNull();
  const theme = param(page, 'tab');
  expect(theme).not.toBe('health');
  await openPlaceTab(page, 'health');
  await expect.poll(async () => Math.abs((await scrollY(page)) - left)).toBeGreaterThan(100);
  await page.waitForTimeout(800);
  const health = await scrollY(page);
  await page.goBack();
  await expect.poll(() => param(page, 'tab')).toBe(theme);
  await page.goBack();
  await expect(read).toBeVisible();
  await expect.poll(async () => Math.abs((await topOf(read)) - TOP)).toBeLessThan(40);
  // Held there: the tab's own start does not pull the page back.
  await stays(page, read);
  await page.goForward();
  await expect.poll(() => param(page, 'tab')).toBe(theme);
  await page.goForward();
  await expect.poll(() => param(page, 'tab')).toBe('health');
  await expect.poll(async () => Math.abs((await scrollY(page)) - health)).toBeLessThan(40);
});

test('Back pressed while the page still glides to a section returns to the link pressed', async ({
  page,
}) => {
  await page.goto(`places/${published.entity('nuts3', 'Cluj').id}`);
  const link = page.locator('lx-place-stat-strip a[href*="#place-stand-out"]').first();
  await scrollTo(page, link);
  for (const wait of [40, 120, 200]) {
    // In the page: the time between the first movement and Back is then not the test runner's.
    await link.evaluate(async (el, ms) => {
      const from = window.scrollY;
      (el as HTMLElement).click();
      const start = performance.now();
      while (Math.abs(window.scrollY - from) < 2 && performance.now() - start < 8000) {
        await new Promise((r) => requestAnimationFrame(r));
      }
      await new Promise((r) => setTimeout(r, ms));
      history.back();
    }, wait);
    await expect.poll(() => new URL(page.url()).hash).toBe('');
    await expect(link).toBeVisible();
    await page.waitForTimeout(1000);
    expect(Math.abs((await topOf(link)) - TOP), `Back after ${wait} ms`).toBeLessThan(40);
  }
});

test('a link far down one Analytics tab shows the tab it opens from its start', async ({
  page,
}) => {
  await page.goto('analytics?tab=relations&rlevel=nuts3');
  const checks = page.locator('lx-relations-with td.actions button').nth(12);
  await scrollTo(page, checks);
  await checks.click();
  await page
    .getByRole('link', { name: /Open in Correlation \(2D\)/ })
    .first()
    .click();
  await expect(page).toHaveURL(/tab=correlation&/);
  await expect(page.getByRole('tab', { name: /Correlation \(2D\)/ })).toBeInViewport();
});

test('another page starts at its top', async ({ page }) => {
  await page.goto('datasets');
  const card = page.locator('main a[href*="/datasets/"]').nth(20);
  await scrollTo(page, card);
  await card.click();
  await expect(page).toHaveURL(/\/datasets\/[a-z]/);
  await expect.poll(() => scrollY(page)).toBe(0);
});

test('Back returns to the reader’s place in a list, Forward to theirs on the page it opened', async ({
  page,
}) => {
  await page.goto('datasets');
  const card = page.locator('main a[href*="/datasets/"]').nth(20);
  await scrollTo(page, card);
  // Where the reader is at the click itself: Playwright may scroll a little between "in view" and the click.
  await page.evaluate(() =>
    addEventListener(
      'pointerdown',
      () => (document.documentElement.dataset['leftAt'] = `${window.scrollY}`),
      { capture: true, once: true },
    ),
  );
  await card.click();
  const left = Number(await page.locator('html').getAttribute('data-left-at'));
  expect(left).toBeGreaterThan(100);
  await expect(page).toHaveURL(/\/datasets\/[a-z]/);
  await expect.poll(() => scrollY(page)).toBe(0);
  await page.goBack();
  await expect(page).toHaveURL(/\/datasets$/);
  await expect.poll(async () => Math.abs((await scrollY(page)) - left)).toBeLessThan(3);
  // Held there: nothing moves the page afterwards.
  await page.waitForTimeout(400);
  expect(Math.abs((await scrollY(page)) - left)).toBeLessThan(3);
  await page.goForward();
  await expect(page).toHaveURL(/\/datasets\/[a-z]/);
  await expect.poll(() => scrollY(page)).toBe(0);
});
