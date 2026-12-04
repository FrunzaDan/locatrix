import { expect, published, test } from './fixtures';

// God's Eye's table view counts an overlay's rows in the plural form of the page's language (an ICU message:
// "1 point" / "140 points"; Romanian one/few/other, "de" from 20 on). The count is the published layer's, never typed in.

const layer = published
  .catalog()
  .overlays!.filter(
    (o) =>
      !o.tiles &&
      o.featureCount >= 20 &&
      published.features(o.id).every((f) => f.geometry.type === 'Point'),
  )
  .sort((a, b) => a.featureCount - b.featureCount)[0];
const count = () => published.features(layer.id).length;
const table = (page: import('@playwright/test').Page) =>
  page.locator('lx-feature-table [lxFeatureCount]');

test('counts the points of an overlay in its table in English', async ({ page }) => {
  await page.goto(`gods-eye?layer=none&overlays=${layer.id}&table=1`);
  await expect(table(page)).toHaveText(`${count().toLocaleString('en-GB')} points`);
});

test('counts the points of an overlay in its table in Romanian, with "de" from 20 on', async ({
  page,
}) => {
  await page.goto(`/ro/gods-eye?layer=none&overlays=${layer.id}&table=1`);
  await expect(table(page)).toHaveText(`${count().toLocaleString('ro-RO')} de puncte`);
});
