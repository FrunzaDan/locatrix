import { audit } from './axe';
import { expect, test } from './fixtures';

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
