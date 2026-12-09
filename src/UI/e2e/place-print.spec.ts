import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { expect, placeTab, published, test } from './fixtures';

// The place page printed as a report (wave 11, roadmap D7): `@media print` shows the values, the credits, the date
// and the link, and nothing interactive. On screen the page is in tabs (2026-12-09); printed, every tab's panel shows.

const DATA_DIR = join(__dirname, '..', 'dist', 'locatrix-web', 'browser', 'data');

test('the place page prints as a report', async ({ page }) => {
  test.skip(
    !existsSync(join(DATA_DIR, 'places')),
    'The built data has no place files (ADR-0037): the report needs them.',
  );
  const county = published.entity('nuts3', 'Cluj');
  await page.goto(`places/${county.id}`);
  await expect(page.getByTestId('place-overview')).toBeVisible();
  const categories = page.locator('section.lx-card.category');
  await expect(categories.first()).toBeAttached();

  // On screen: the actions and the tabs are there, the print-only lines and the other tabs' panels are not.
  await expect(page.getByRole('button', { name: 'Copy link to this view' })).toBeVisible();
  await expect(page.locator('lx-place-tab-bar')).toBeVisible();
  await expect(page.getByText(/^Printed from/)).toBeHidden();
  await expect(categories.first()).toBeHidden();
  await expect(placeTab(page, 'data').panel).toBeHidden();

  await page.emulateMedia({ media: 'print' });

  // Nothing interactive, no shell chrome.
  await expect(page.getByRole('button', { name: 'Copy link to this view' })).toBeHidden();
  await expect(page.getByRole('link', { name: 'Show on map' })).toBeHidden();
  await expect(page.getByRole('heading', { level: 2, name: 'Downloads' })).toBeHidden();
  await expect(page.locator('aside.sidebar')).toBeHidden();
  await expect(page.locator('header.topbar')).toBeHidden();
  await expect(page.getByRole('searchbox')).toBeHidden();
  await expect(page.locator('lx-place-tab-bar')).toBeHidden();

  // The report: name, headline values, every category's values, credits, date and link.
  await expect(page.locator('h1')).toHaveText(county.name);
  await expect(
    page.locator('section[aria-labelledby="place-headlines"] lx-kpi-card').first(),
  ).toBeVisible();
  const count = await categories.count();
  expect(count).toBeGreaterThan(0);
  for (let i = 0; i < count; i++) {
    await expect(categories.nth(i).getByRole('heading', { level: 2 })).toBeVisible();
  }
  await expect(categories.first().locator('table.values-table').first()).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: 'Sources and licences' })).toBeVisible();
  await expect(page.locator('lx-source-attribution').first()).toBeVisible();
  const colophon = page.locator('.print-colophon');
  await expect(colophon).toBeVisible();
  await expect(colophon).toContainText('Printed from Locatrix on');
  await expect(colophon).toContainText(new Date().toLocaleDateString('en-GB', { year: 'numeric' }));
  await expect(colophon).toContainText(page.url());
});
