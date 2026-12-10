import { audit } from './axe';
import { expect, published, test } from './fixtures';

// Category pages (UX wave 3, ADR-0079): `/categories/<id>`. Everything is read from the published catalog: the first
// top-level category with a child (else the first one), an alias when the catalog has one.

const { categories = [], datasets } = published.catalog();
const parent =
  categories.find((c) => !c.parent && categories.some((k) => k.parent === c.id)) ??
  categories.find((c) => !c.parent);
const aliased = categories.find((c) => (c.aliases ?? []).length > 0);

test('a category page shows its hero, small maps, datasets and links, and every part links on', async ({
  page,
}) => {
  test.skip(!parent, 'the published catalog names no category');
  const id = parent?.id ?? '';
  const scope = new Set([id, ...categories.filter((c) => c.parent === id).map((c) => c.id)]);
  const count = datasets.filter((d) => scope.has(d.category)).length;
  await page.goto(`categories/${id}`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(parent?.name ?? '');
  await expect(page.locator('.hero .stat').first()).toContainText(String(count));

  // Sub-categories open their own page, which links back to this one.
  const child = categories.find((c) => c.parent === id);
  if (child) {
    await expect(page.locator('.hero .chips a', { hasText: child.name })).toHaveAttribute(
      'href',
      new RegExp(`/categories/${child.id}$`),
    );
  }

  // Each small map is an SVG with a hidden list of its places, one tab stop, linking to their pages.
  const maps = page.locator('lx-category-key-map');
  if ((await maps.count()) > 0) {
    const first = maps.first();
    await expect(first.locator('path.place').first()).toBeVisible();
    await expect(first.locator('h3 a')).toHaveAttribute('href', /\/explore\?dataset=/);
    const places = first.locator('ul.list a');
    await expect(places.first()).toHaveAttribute('href', /\/places\//);
    await expect(first.locator('ul.list a[tabindex="0"]')).toHaveCount(1);
  }

  // Datasets: one card per dataset of the category and its sub-categories.
  await expect(page.locator('lx-category-datasets h4 a')).toHaveCount(count);
  await audit(page);

  // A dataset card opens its page.
  const card = page.locator('lx-category-datasets h4 a').first();
  const title = (await card.textContent())?.trim() ?? '';
  await card.click();
  await expect(page).toHaveURL(/\/datasets\/[^/?#]+$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(title);
});

test('a dashboard tile opens its category page', async ({ page }) => {
  test.skip(!parent, 'the published catalog names no category');
  await page.goto('dashboard');
  await page
    .locator('.categories .tile h3')
    .getByRole('link', { name: parent?.name ?? '', exact: true })
    .click();
  await expect(page).toHaveURL(new RegExp(`/categories/${parent?.id}$`));
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(parent?.name ?? '');
});

test('an old category id opens the category that took its place', async ({ page }) => {
  test.skip(!aliased, 'the published catalog has no category alias');
  await page.goto(`categories/${aliased?.aliases?.[0]}`);
  await expect(page).toHaveURL(new RegExp(`/categories/${aliased?.id}$`));
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(aliased?.name ?? '');
});

test('an unknown category says so and links to the published ones', async ({ page }) => {
  await page.goto('categories/no-such-category');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Category not found');
  await expect(page.locator('.not-found .chips a')).toHaveCount(
    categories.filter((c) => !c.parent).length,
  );
  await audit(page);
});
