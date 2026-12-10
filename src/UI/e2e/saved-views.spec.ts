import { audit } from './axe';
import { expect, mapReady, test } from './fixtures';

// Saved views (idea 9, 2026-12-10): Save view on Explore names the address and keeps it in this browser; the dashboard
// lists it, reopens it, and copies one link holding every view, which offers them to another browser.

test('saves an Explore view, lists it on the dashboard, reopens it and shares the list', async ({
  page,
  browser,
}) => {
  await page.goto('explore');
  await mapReady(page);
  const address = page.url();

  await page.getByRole('button', { name: 'Save view' }).click();
  const dialog = page.getByRole('dialog', { name: 'Save view' });
  await expect(dialog).toBeVisible();
  await audit(page, dialog);
  await dialog.getByRole('textbox', { name: 'Name' }).fill('My county map');
  await dialog.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('button', { name: 'Saved view' })).toBeVisible();

  await page.goto('dashboard');
  const section = page.getByRole('region', { name: 'Saved views' });
  await expect(section.getByRole('link', { name: 'My county map' })).toBeVisible();
  await audit(page, section);

  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await section.getByRole('button', { name: 'Copy link to all' }).click();
  const shared = await page.evaluate(() => navigator.clipboard.readText());
  expect(shared).toContain('/dashboard?views=');

  await section.getByRole('link', { name: 'My county map' }).click();
  await expect(page).toHaveURL(address);

  // Another browser opens the shared link and adds the view.
  const other = await browser.newContext();
  const second = await other.newPage();
  await second.goto(shared);
  await expect(second.getByText('Saved views in this link: My county map.')).toBeVisible();
  await second.getByRole('button', { name: 'Add to my saved views' }).click();
  await expect(second.getByRole('link', { name: 'My county map' })).toBeVisible();
  await expect(second).not.toHaveURL(/views=/);
  await other.close();
});
