import { expect, formatted, mapReady, published, test } from './fixtures';

// Explore by county and by municipality (UAT). Expected values come from the published data.

const SCHOOLS = 'dataset=ro-school-network&indicator=education_units';

test('maps counties by default and loads municipality boundaries only when asked', async ({
  page,
}) => {
  const lau: string[] = [];
  page.on('request', (r) => r.url().includes('boundaries-lau') && lau.push(r.url()));
  await page.goto(`/explore?${SCHOOLS}`);
  await mapReady(page);
  await expect(page.getByRole('tab', { name: 'Counties' })).toBeVisible();
  await expect(page.getByText(`${published.count('nuts3')} counties`)).toBeVisible();
  expect(lau).toEqual([]);

  await page.getByRole('radio', { name: 'Municipality (UAT)' }).click();
  await expect(page.getByRole('tab', { name: 'Municipalities' })).toBeVisible();
  await expect(
    page.getByText(`${formatted(published.count('lau'), 0)} municipalities`),
  ).toBeVisible();
  await expect.poll(() => lau.length).toBe(1);
});

test('filters municipalities by name and shows one with its rank among all of them', async ({
  page,
}) => {
  const uat = published.entity('lau', 'Municipiul Cluj-Napoca');
  const units = published.value('ro-school-network', 'education_units', uat.id, '2025-2026');
  const total = formatted(published.count('lau'), 0);

  await page.goto(`/explore?${SCHOOLS}&level=lau`);
  await mapReady(page);
  await page.getByLabel('Filter municipalities by name').fill('cluj-nap');
  await expect(page.getByText(`1 of ${total} municipalities`)).toBeVisible();
  await page.getByRole('cell', { name: uat.name }).click();

  const panel = page.locator('lx-entity-panel');
  await expect(panel.getByRole('heading', { level: 2 })).toHaveText(uat.name);
  await expect(panel).toContainText('municipiu · urban · Cluj');
  await expect(panel).toContainText(`${formatted(units, 0)} units`);
  await expect(panel).toContainText(`of ${total}`);
});

test('keeps the county map for a dataset that has no municipality values', async ({ page }) => {
  await page.goto('/explore?dataset=ro-gdp-nuts3&indicator=gdp_per_inhabitant&level=lau');
  await mapReady(page);
  await expect(page.getByRole('radio', { name: 'Municipality (UAT)' })).toBeDisabled();
  await expect(page.getByRole('tab', { name: 'Counties' })).toBeVisible();
});

test('drills into the municipalities of a county from the county map', async ({ page }) => {
  const county = published.entity('nuts3', 'Cluj');
  const uats = published.entities().filter((e) => e.parentId === county.id);
  await page.goto(`/explore?${SCHOOLS}`);
  await page.getByLabel('Filter counties by name').fill(county.name);
  await page.getByRole('cell', { name: county.name, exact: true }).click();
  await page.getByRole('tab', { name: `Municipalities in ${county.name}` }).click();
  await expect(page.getByText(`${uats.length} municipalities`)).toBeVisible();
});
