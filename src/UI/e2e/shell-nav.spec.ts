import { audit } from './axe';
import { expect, test } from './fixtures';

// The shell (UX wave, agent N): collapsible sidebar, shortcuts sheet, "go to" keys, back to top, recent searches.

const sidebar = (page: import('@playwright/test').Page) => page.locator('aside#main-navigation');
const width = async (page: import('@playwright/test').Page) =>
  Math.round((await sidebar(page).boundingBox())!.width);

test('the sidebar collapses to an icon rail, is remembered after a reload, and passes axe in both states', async ({
  page,
}) => {
  await page.goto('datasets');
  await expect(page.getByRole('heading', { level: 1, name: 'Datasets' })).toBeVisible();
  expect(await width(page)).toBe(248);
  await audit(page);

  const collapse = page.getByRole('button', { name: 'Collapse sidebar' });
  await expect(collapse).toHaveAttribute('aria-expanded', 'true');
  await collapse.click();
  const expand = page.getByRole('button', { name: 'Expand sidebar' });
  await expect(expand).toHaveAttribute('aria-expanded', 'false');
  await expect.poll(() => width(page)).toBe(64);
  expect(await page.evaluate(() => localStorage.getItem('lx-nav'))).toBe('rail');
  // Links keep their names; the name shows as a tooltip on the right.
  const link = page.getByRole('link', { name: 'Explore', exact: true });
  await expect(link).toBeVisible();
  await link.hover();
  await expect
    .poll(() =>
      link.evaluate((el) => {
        const tip = getComputedStyle(el, '::after');
        return `${tip.content}|${tip.opacity}`;
      }),
    )
    .toBe('"Explore"|1');
  await audit(page);

  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: 'Datasets' })).toBeVisible();
  expect(await width(page)).toBe(64);

  await page.keyboard.press('[');
  await expect.poll(() => width(page)).toBe(248);
  expect(await page.evaluate(() => localStorage.getItem('lx-nav'))).toBe('full');
});

test(
  'the keys: ? opens the shortcuts sheet, Escape closes it, g then e goes to Explore',
  { tag: '@smoke' },
  async ({ page }) => {
    await page.goto('datasets');
    await expect(page.getByRole('heading', { level: 1, name: 'Datasets' })).toBeVisible();
    await page.keyboard.press('?');
    const sheet = page.getByRole('dialog', { name: 'Keyboard shortcuts' });
    await expect(sheet).toBeVisible();
    await expect(sheet).toBeFocused();
    await audit(page);
    await page.keyboard.press('Escape');
    await expect(sheet).toBeHidden();

    await page.keyboard.press('g');
    await page.keyboard.press('e');
    await expect(page).toHaveURL(/\/en\/explore/);
  },
);

test('/ opens the search palette, and a chosen place is offered again as a recent one', async ({
  page,
}) => {
  await page.goto('datasets');
  await page.keyboard.press('/');
  const box = page.getByRole('combobox', { name: 'Search places, data and pages' });
  await expect(box).toBeFocused();
  await box.fill('a');
  await page.getByRole('group', { name: 'Places' }).getByRole('option').first().click();
  await expect(page).not.toHaveURL(/\/datasets$/);
  const stored = await page.evaluate(() => localStorage.getItem('lx-recent'));
  expect(stored).not.toBeNull();
  expect(stored).not.toContain('"a"');
  await page.goto('datasets');
  await page.getByRole('button', { name: 'Search places, data and pages' }).click();
  await expect(page.getByRole('group', { name: 'Recent' })).toBeVisible();
  await page.getByRole('option', { name: 'Clear recent' }).click();
  expect(await page.evaluate(() => localStorage.getItem('lx-recent'))).toBeNull();
});

test('a long page shows a back-to-top button that returns to the heading', async ({ page }) => {
  await page.goto('about');
  const top = page.getByRole('button', { name: 'Back to top' });
  await expect(top).toBeHidden();
  // Scroll only once the page has rendered its data: swapping the loading state for the content resets the scroll.
  await expect(page.locator('#about-what')).toBeVisible();
  await expect(page.locator('main lx-view-state')).toHaveCount(0);
  // Make sure the page is longer than two screens.
  await page.evaluate(() => {
    const spacer = document.createElement('div');
    spacer.style.height = '4000px';
    document.querySelector('main')!.append(spacer);
    window.scrollTo(0, document.body.scrollHeight);
  });
  await expect(top).toBeVisible();
  await top.click();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
  await expect(page.locator('main#main-content h1').first()).toBeFocused();
});

test('a link with a fragment scrolls to its element once the page has rendered it, and focuses it', async ({
  page,
}) => {
  // Stands in for the targets pages render after their data loads: it appears once the page has rendered its data
  // (content rendered later above it would push it away) and no sooner than 800 ms, so it is never there at once.
  await page.addInitScript(() => {
    const start = performance.now();
    const timer = setInterval(() => {
      const rendered =
        document.getElementById('about-what') && !document.querySelector('main lx-view-state');
      if (!rendered || performance.now() - start < 800) {
        return;
      }
      clearInterval(timer);
      const target = document.createElement('div');
      target.id = 'lx-probe';
      target.style.cssText = 'margin-top: 3000px; height: 40px';
      target.textContent = 'probe';
      document.querySelector('main')?.append(target);
    }, 50);
  });
  await page.goto('about#lx-probe');
  const probe = page.locator('#lx-probe');
  await expect(probe).toBeFocused();
  await expect(probe).toHaveClass(/lx-target-flash/);
  await expect(probe).toBeInViewport();
});

test('on a narrow screen the sidebar slides in over the page and closes with Escape', async ({
  page,
}) => {
  await page.setViewportSize({ width: 800, height: 700 });
  await page.goto('datasets');
  const menu = page.getByRole('button', { name: 'Toggle navigation' });
  await expect(menu).toHaveAttribute('aria-expanded', 'false');
  await menu.click();
  await expect(menu).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByRole('link', { name: 'Explore', exact: true })).toBeVisible();
  await audit(page);
  await page.keyboard.press('Escape');
  await expect(menu).toHaveAttribute('aria-expanded', 'false');
  await expect(menu).toBeFocused();

  // The focus is in the menu, Tab goes to its links, and a link to the page shown closes it.
  await menu.click();
  await expect(sidebar(page).locator('a.brand')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Dashboard', exact: true })).toBeFocused();
  await sidebar(page).getByRole('link', { name: 'Datasets', exact: true }).click();
  await expect(menu).toHaveAttribute('aria-expanded', 'false');
});

test('on a phone on its side the menu scrolls to its last links and has a button that closes it', async ({
  page,
}) => {
  await page.setViewportSize({ width: 844, height: 390 });
  await page.goto('datasets');
  await page.getByRole('button', { name: 'Toggle navigation' }).click();
  const last = page.getByRole('link', { name: 'Data operations' });
  await expect(last).not.toBeInViewport();
  await sidebar(page).hover();
  await page.mouse.wheel(0, 600);
  await expect(last).toBeInViewport();
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  await page.getByRole('button', { name: 'Close menu' }).click();
  await expect(last).not.toBeInViewport();
  expect(await page.evaluate(() => localStorage.getItem('lx-nav'))).toBeNull();
});

test('the browser tab keeps the name of a dataset through a tab and Back', async ({ page }) => {
  await page.goto('datasets/ro-gdp-nuts3');
  const name = `${(await page.getByRole('heading', { level: 1 }).textContent())!.trim()} · Clar`;
  await expect(page).toHaveTitle(name);
  await page.locator('lx-tab-bar').getByRole('link', { name: 'Indicators' }).click();
  await expect(page).toHaveURL(/tab=indicators/);
  await page.waitForTimeout(300);
  await expect(page).toHaveTitle(name);
  await page.goBack();
  await expect(page).not.toHaveURL(/tab=/);
  await page.waitForTimeout(300);
  await expect(page).toHaveTitle(name);
});
