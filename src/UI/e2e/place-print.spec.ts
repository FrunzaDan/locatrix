import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { expect, published, test } from './fixtures';

// The place page printed as a report (wave 11, roadmap D7): `@media print` shows the values, the credits, the date
// and the link, and nothing interactive.

const DATA_DIR = join(__dirname, '..', 'dist', 'locatrix-web', 'browser', 'data');

test('the place page prints as a report', async ({ page }) => {
  test.skip(
    !existsSync(join(DATA_DIR, 'places')),
    'The built data has no place files (ADR-0037): the report needs them.',
  );
  const county = published.entity('nuts3', 'Cluj');
  await page.goto(`places/${county.id}`);
  await expect(page.getByRole('heading', { level: 2, name: 'Values by category' })).toBeVisible();

  // On screen: the actions are there and the print-only lines are not.
  await expect(page.getByRole('button', { name: 'Copy link to this view' })).toBeVisible();
  await expect(page.getByText(/^Printed from/)).toBeHidden();

  await page.emulateMedia({ media: 'print' });

  // Nothing interactive, no shell chrome.
  await expect(page.getByRole('button', { name: 'Copy link to this view' })).toBeHidden();
  await expect(page.getByRole('link', { name: 'Show on map' })).toBeHidden();
  await expect(page.getByRole('heading', { level: 2, name: 'Downloads' })).toBeHidden();
  await expect(page.locator('aside.sidebar')).toBeHidden();
  await expect(page.locator('header.topbar')).toBeHidden();
  await expect(page.getByRole('searchbox')).toBeHidden();

  // The report: name, headline values, values by category, credits, date and link.
  await expect(page.locator('h1')).toHaveText(county.name);
  await expect(page.getByRole('heading', { level: 2, name: 'Headline values' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: 'Values by category' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: 'Sources and licences' })).toBeVisible();
  await expect(page.locator('lx-source-attribution').first()).toBeVisible();
  const colophon = page.locator('.print-colophon');
  await expect(colophon).toBeVisible();
  await expect(colophon).toContainText('Printed from Locatrix on');
  await expect(colophon).toContainText(new Date().toLocaleDateString('en-GB', { year: 'numeric' }));
  await expect(colophon).toContainText(page.url());
});
