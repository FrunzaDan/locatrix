import { expect, published, test } from './fixtures';

// Observed and modelled indicators (ADR-0041). The published data has no modelled indicator yet (RO-ADAPT comes in
// wave 15), so the kind filter must not be offered and a `kind=` link must list every dataset; component specs cover
// the modelled side with fake data. Once a modelled indicator is published, this checks the filter instead.

const listed = () => published.catalog().datasets.filter((d) => d.status !== 'failed');
const isModelled = (i: object) => (i as { kind?: string }).kind === 'modelled';

test('the dataset list offers a kind filter only when the catalog holds a modelled indicator', async ({
  page,
}) => {
  const datasets = listed();
  const modelled = datasets.filter((d) => d.indicators.some(isModelled));
  await page.goto('datasets?kind=modelled');
  const kind = page.locator('.filters mat-form-field').filter({ hasText: 'Kind' });
  if (modelled.length === 0) {
    await expect(kind).toHaveCount(0);
    await expect(page.locator('.card')).toHaveCount(datasets.length);
  } else {
    await expect(kind).toHaveCount(1);
    await expect(page.locator('.card')).toHaveCount(modelled.length);
  }
});
