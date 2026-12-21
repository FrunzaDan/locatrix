import { expect, param, published, test } from './fixtures';

// Analytics keeps its state in the URL (utils/analytics-url-state.ts). Ids and periods come from the published data.

test('changes replace the URL, and back returns to the previous link', async ({ page }) => {
  const timis = published.entity('nuts3', 'Timiș');
  const cluj = published.entity('nuts3', 'Cluj');
  await page.goto(`analytics?places=${timis.id}`);
  await expect(page.locator('lx-compare-panel mat-chip-row')).toHaveCount(1);
  await page.goto(`analytics?places=${timis.id},${cluj.id}`);
  await expect(page.locator('lx-compare-panel mat-chip-row')).toHaveCount(2);

  await page.getByRole('button', { name: `Remove ${cluj.name}` }).click();
  await expect.poll(() => param(page, 'places')).toBe(timis.id);
  await page.getByRole('tab', { name: /Correlation \(2D\)/ }).click();
  await expect.poll(() => param(page, 'tab')).toBe('correlation');

  // Neither the removal nor the tab switch added a history entry: back leaves the second link entirely.
  await page.goBack();
  await expect.poll(() => param(page, 'places')).toBe(timis.id);
  await expect.poll(() => param(page, 'tab')).toBe('compare');
  await expect(page.locator('lx-compare-panel mat-chip-row')).toHaveCount(1);
});
