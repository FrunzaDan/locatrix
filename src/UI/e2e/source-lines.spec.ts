import { audit } from './axe';
import { expect, published, test } from './fixtures';

// Three or more sources are one button that opens their names in place; no block names a source twice (ADR-0124).

test('a category names its many sources behind their count, and paper gets them all', async ({
  page,
}) => {
  await page.goto('categories/health');
  const line = page.locator('.hero lx-source-chip');
  const button = line.getByRole('button', { name: /^Sources \(\d+\)$/ });
  await expect(button).toBeVisible();
  const count = Number((await button.textContent())!.match(/\((\d+)\)/)![1]);
  expect(count).toBeGreaterThan(2);
  await expect(line.locator('a.source')).toHaveCount(0);

  await page.emulateMedia({ media: 'print' });
  await expect(line.locator('.printed')).toBeVisible();
  await page.emulateMedia({ media: 'screen' });
  await expect(line.locator('.printed')).toBeHidden();

  // From the keyboard: the button keeps the focus, and the names come right after it.
  await button.focus();
  await page.keyboard.press('Enter');
  await expect(button).toHaveAttribute('aria-expanded', 'true');
  await expect(button).toBeFocused();
  await expect(line.locator('a.source')).toHaveCount(count);
  await audit(page, line);
  await page.keyboard.press('Tab');
  await expect(line.locator('a.source').first()).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/about#source-/);
});

test('on a phone the opened names stay inside the page', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await page.goto('categories/health');
  const line = page.locator('.hero lx-source-chip');
  await line.locator('button.more').click();
  await expect(line.locator('a.source').first()).toBeVisible();
  const over = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(over).toBeLessThanOrEqual(0);
  await audit(page, line);
});

test('a place’s card in God’s Eye never names a source twice', async ({ page }) => {
  const place = published.entity('nuts3', 'Giurgiu');
  await page.goto(`gods-eye?layer=ro-gdp-nuts3/gdp_per_inhabitant&place=${place.id}`);
  const credit = page.locator('lx-place-dossier lx-source-attribution').first();
  await expect(credit).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('lx-place-dossier lx-source-chip')).toHaveCount(0);
  await expect(credit.locator('a.credit').first()).toHaveAttribute('href', /\/about#source-/);
});
