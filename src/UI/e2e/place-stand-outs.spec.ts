import type { Locator } from '@playwright/test';
import { expect, published, test } from './fixtures';

// The Stands out tab lists its values by category, the first few of each (ADR-0126).

const LISTS = 'section[aria-labelledby="place-stand-out"]';
const top = (target: Locator) => target.evaluate((el) => el.getBoundingClientRect().top);

test('"Show all" lists a category whole, and Back from one of its values returns to that value', async ({
  page,
}) => {
  await page.goto(`places/${published.entity('nuts3', 'Vaslui').id}?tab=stand-out`);
  const group = page.locator(`${LISTS} .group:has(button.all)`).last();
  await expect(group).toBeVisible({ timeout: 20_000 });
  // No row leads to the same page twice.
  const twice = await page.locator(`${LISTS} .row`).evaluateAll(
    (rows) =>
      rows.filter((row) => {
        const links = [...row.querySelectorAll('a')].map((a) => a.getAttribute('href'));
        return new Set(links).size < links.length;
      }).length,
  );
  expect(twice).toBe(0);
  const id = await group.getAttribute('data-category');
  const list = page.locator(`${LISTS} lx-place-stand-out-groups`).last();
  const whole = list.locator(`.group[data-category="${id}"]`);
  const total = Number(/ of (\d+)$/.exec(await whole.locator('.count').innerText())![1]);
  await whole.locator('button.all').focus();
  await page.keyboard.press('Enter');
  await expect(whole.locator('.row')).toHaveCount(total);
  await expect(whole.locator('button.all')).toHaveCount(0);
  await expect(whole.locator('.row').nth(3).locator('a.name')).toBeFocused();

  const last = whole.locator('.row').last().locator('a.name');
  await last.scrollIntoViewIfNeeded();
  await page.waitForTimeout(600);
  const before = await top(last);
  await last.click();
  await expect(page).toHaveURL(/\/datasets\//);
  await page.goBack();
  await expect(whole.locator('.row')).toHaveCount(total, { timeout: 20_000 });
  await expect(last).toBeInViewport();
  await expect.poll(async () => Math.abs((await top(last)) - before)).toBeLessThan(40);
});
