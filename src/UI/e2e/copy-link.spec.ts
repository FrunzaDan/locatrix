import type { Locator, Page } from '@playwright/test';
import { expect, mapReady, param, published, test } from './fixtures';

// "Copy link" (lx-copy-link) copies the page's address, whose query holds the whole view; the copied link must reopen
// the same view. Ids come from the published data.

test.use({ permissions: ['clipboard-read', 'clipboard-write'] });

/** Clicks "Copy link", checks both confirmations, and returns what the clipboard holds. */
async function copyLink(page: Page, scope: Locator): Promise<string> {
  const button = scope.getByRole('button', { name: 'Copy link to this view' });
  await button.click();
  await expect(page.locator('mat-snack-bar-container')).toContainText('Link copied');
  await expect(scope.locator('lx-copy-link [role="status"]')).toHaveText(/^Link copied\./);
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toBe(page.url());
  return copied;
}

/** The query of a URL as sorted pairs, so two links that open the same view compare equal. */
function query(url: string): string[][] {
  return [...new URL(url).searchParams.entries()].sort();
}

test('Explore: after choosing an indicator and a level, the copied link reopens them', async ({
  page,
}) => {
  test.slow(); // two loads of the municipality map
  const schools = published.dataset('ro-school-network');
  const indicator = schools.indicators.find((i) => i.id === 'education_units')!;
  await page.goto('explore');
  await mapReady(page);
  // Choose from the controls, as a person does: the page writes its choice into the URL.
  // The picker is searched: typing the name lists it first.
  await page.getByRole('combobox', { name: 'Indicator', exact: true }).fill(indicator.name);
  await page.getByRole('option', { name: indicator.name, exact: true }).first().click();
  await expect.poll(() => param(page, 'indicator')).toBe(indicator.id);
  expect(param(page, 'dataset')).toBe(schools.id);
  // The finest of the map's levels (the last toggle), when this dataset has it.
  const fine = page.getByRole('radiogroup', { name: 'Map level' }).getByRole('radio').last();
  if ((await fine.count()) > 0 && (await fine.isEnabled())) {
    const coarse = param(page, 'level');
    await fine.click();
    await expect.poll(() => param(page, 'level')).not.toBe(coarse);
  }

  const copied = await copyLink(page, page.locator('lx-page-header'));

  // Reopen it in the same tab: a background tab does not draw the map.
  const again = page;
  await again.goto('about:blank');
  await again.goto(copied);
  await mapReady(again);
  await expect(again.getByRole('combobox', { name: 'Indicator', exact: true })).toHaveValue(
    indicator.name,
  );
  if ((await fine.count()) > 0) {
    await expect(
      again.getByRole('radiogroup', { name: 'Map level' }).getByRole('radio').last(),
    ).toBeChecked({ checked: await fine.isChecked() });
  }
  await expect(again.locator('lx-link-notice [role="status"]')).toHaveCount(0);
  await expect.poll(() => query(again.url())).toEqual(query(copied));
});
