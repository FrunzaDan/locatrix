import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { expect, openPlaceTab, placeTab, published, test } from './fixtures';

// The place page printed (wave 11, roadmap D7): the Overview prints as one summary of the place (its content:
// place-sheet.spec.ts), any other tab prints itself with its credits; both with the date and the link, and nothing
// interactive.

const DATA_DIR = join(__dirname, '..', 'dist', 'locatrix-web', 'browser', 'data');

test.beforeEach(() => {
  test.skip(
    !existsSync(join(DATA_DIR, 'places')),
    'The built data has no place files (ADR-0037): the report needs them.',
  );
});

/** What every printed tab ends with: the date and the address of the page. */
async function expectColophon(page: Page): Promise<void> {
  const colophon = page.locator('.print-colophon');
  await expect(colophon).toBeVisible();
  await expect(colophon).toContainText('Printed from Clar on');
  await expect(colophon).toContainText(new Date().toLocaleDateString('en-GB', { year: 'numeric' }));
  await expect(colophon).toContainText(page.url());
}

/** The A4 pages the page prints on. */
async function pagesPrinted(page: Page): Promise<number> {
  const pdf = (await page.pdf({ format: 'A4' })).toString('latin1');
  return (pdf.match(/\/Type\s*\/Page\b(?!s)/g) ?? []).length;
}

test('the Overview prints as a summary of the place, without any tab', async ({
  page,
  browserName,
}) => {
  const county = published.entity('nuts3', 'Cluj');
  await page.goto(`places/${county.id}`);
  await expect(page.getByTestId('place-overview')).toBeVisible();

  // On screen: the actions and the tabs are there, the print-only lines are not.
  await expect(page.getByRole('button', { name: 'Copy link to this view' })).toBeVisible();
  await expect(page.locator('lx-tab-bar:has([data-testid="place-tabs"])')).toBeVisible();
  await expect(page.getByText(/^Printed from/)).toBeHidden();

  await page.emulateMedia({ media: 'print' });

  // Nothing interactive, no shell chrome.
  await expect(page.getByRole('button', { name: 'Copy link to this view' })).toBeHidden();
  await expect(page.getByRole('link', { name: 'Show on map' })).toBeHidden();
  await expect(page.locator('aside.sidebar')).toBeHidden();
  await expect(page.locator('header.topbar')).toBeHidden();
  await expect(page.getByRole('searchbox')).toBeHidden();
  await expect(page.locator('lx-tab-bar:has([data-testid="place-tabs"])')).toBeHidden();

  // The summary: name, sentences, its own credits, date and link; no tab.
  await expect(page.locator('h1')).toHaveText(county.name);
  await expect(page.getByTestId('place-sheet-said')).toBeVisible();
  await expect(page.locator('#place-tab-panels > div.tab-panel:visible')).toHaveCount(0);
  await expect(page.locator('section.lx-card.category')).toHaveCount(0);
  await expect(page.getByTestId('place-sheet-sources')).toBeVisible();
  await expectColophon(page);
  if (browserName === 'chromium') {
    expect(await pagesPrinted(page)).toBeLessThanOrEqual(2);
  }
});

test('a category and the Data tab print themselves, with their sources once', async ({ page }) => {
  const county = published.entity('nuts3', 'Cluj');
  await page.goto(`places/${county.id}?tab=economy`);
  const category = page.locator('section.lx-card.category');
  await expect(category.locator('table.values-table').first()).toBeVisible();
  await page.emulateMedia({ media: 'print' });
  await expect(category).toHaveCount(1);
  await expect(category.getByRole('heading', { level: 2 })).toBeVisible();
  await expect(category.locator('table.values-table').first()).toBeVisible();
  await expect(category.locator('lx-source-attribution').first()).toBeVisible();
  await expect(page.locator('.print-colophon lx-source-attribution')).toHaveCount(0);
  await expect(placeTab(page, 'overview').panel).toBeHidden();
  await expectColophon(page);

  await page.emulateMedia({ media: 'screen' });
  await openPlaceTab(page, 'data');
  await page.emulateMedia({ media: 'print' });
  await expect(page.getByRole('heading', { level: 2, name: 'Sources and licences' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: 'Downloads' })).toBeHidden();
  await expect(category).toBeHidden();
});

test('bars and marks keep their colour on paper, buttons do not print', async ({ page }) => {
  const village = published.entity('lau', 'Biertan');
  for (const [tab, view] of [
    ['public-money', 'lx-place-budget'],
    ['demographics', 'lx-place-generations'],
  ]) {
    await page.goto(`places/${village.id}?tab=${tab}`);
    await expect(page.locator(`${view} .fill`).first()).toBeAttached();
    await page.emulateMedia({ media: 'print' });
    await expect(page.locator(`${view} .fill`).first()).toHaveCSS('print-color-adjust', 'exact');
    await expect(page.locator(`${view} .no-print`).first()).toBeHidden();
    await page.emulateMedia({ media: 'screen' });
  }
});
