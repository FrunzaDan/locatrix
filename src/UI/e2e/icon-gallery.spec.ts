import { audit } from './axe';
import { expect, published, test } from './fixtures';

// The icon gallery of Data operations (features/admin/icon-gallery): opened by its button or a link, it lists what the
// app's icon tables and the published catalog hold. Expected names and counts are read from the built data.

test('Data operations opens the icon gallery on request; every layer, topic and theme is there, axe passes', async ({
  page,
}) => {
  await page.goto('admin');
  const section = page.locator('section#icons');
  await expect(section.locator('lx-icon-gallery')).toHaveCount(0);
  const button = section.getByRole('button', { name: 'Show the gallery' });
  await button.focus();
  await page.keyboard.press('Enter');
  await expect(section.getByRole('heading', { name: /^Needs a look \(\d/ })).toBeVisible();

  const catalog = published.catalog();
  const overlays = (catalog.overlays ?? []).filter((o) => o.status !== 'failed');
  await expect(section.locator('[data-overlay]')).toHaveCount(overlays.length);
  for (const theme of ['light', 'dark']) {
    await expect(
      section.locator(`lx-gallery-markers [data-sample-theme="${theme}"]`).first(),
    ).toBeVisible();
  }

  // A category's indicators are listed when it is opened.
  const topics = section.locator('[data-topics]').first();
  await topics.locator('summary').click();
  await expect(topics.locator('.indicators li').first()).toBeVisible();

  const all = await section.locator('[data-icon]').count();
  await section.getByRole('searchbox').fill('pharmacy');
  await expect(section.locator('[data-icon="local_pharmacy"]')).toBeVisible();
  expect(await section.locator('[data-icon]').count()).toBeLessThan(all);
  await audit(page, section);
});

test('a link to #icons opens the gallery, in Romanian too', async ({ page }) => {
  await page.goto('/ro/admin#icons');
  await expect(page.getByRole('heading', { name: 'Pictograme, marcaje și legende' })).toBeVisible();
  await expect(page.locator('section#icons lx-gallery-markers svg').first()).toBeVisible();
});
