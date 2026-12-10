import { audit } from './axe';
import { expect, published, test } from './fixtures';

// ADR-0047: category aliases and parents. Everything is read from the published catalog; a catalog without an alias
// or a parent (built before the category moves) skips the test that needs one.

const { categories = [], datasets } = published.catalog();
const nameOf = (id: string) => categories.find((c) => c.id === id)?.name ?? id;
const aliased = categories.find((c) => (c.aliases ?? []).length > 0);
const parent = categories.find((c) => categories.some((k) => k.parent === c.id));

test('an old category link opens the category that took its place', async ({ page }) => {
  test.skip(!aliased, 'the published catalog has no category alias');
  const alias = aliased?.aliases?.[0] ?? '';
  await page.goto(`datasets?category=${alias}`);
  await expect(page.getByRole('combobox', { name: 'Category' })).toContainText(
    nameOf(aliased?.id ?? ''),
  );
  const scope = new Set([aliased?.id]);
  const count = datasets.filter((d) => scope.has(d.category)).length;
  await expect(page.locator('lx-dataset-list-page .card')).toHaveCount(count);
  await audit(page);
});

test('a parent category lists its children datasets, in the filter and from its dashboard tile', async ({
  page,
}) => {
  test.skip(!parent, 'the published catalog has no parent category');
  const id = parent?.id ?? '';
  const scope = new Set([id, ...categories.filter((c) => c.parent === id).map((c) => c.id)]);
  const count = datasets.filter((d) => scope.has(d.category)).length;
  await page.goto('dashboard');
  // The tile's counts link to the dataset list (its heading opens the category's page, UX wave 3).
  await page
    .locator('.categories .tile')
    .filter({ has: page.getByRole('heading', { name: nameOf(id), exact: true }) })
    .locator('.counts a')
    .click();
  await expect(page).toHaveURL(new RegExp(`datasets\\?category=${encodeURIComponent(id)}`));
  await expect(page.locator('lx-dataset-list-page .card')).toHaveCount(count);

  // The filter lists the children under their parent.
  await page.getByRole('combobox', { name: 'Category' }).click();
  const child = categories.find((c) => c.parent === id);
  await expect(
    page.getByRole('option', { name: `– ${nameOf(child?.id ?? '')}`, exact: true }),
  ).toBeVisible();
  await audit(page);
});
