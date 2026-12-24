import { audit } from './axe';
import { expect, published, test } from './fixtures';

// UX wave (agent D): About's sources and the dataset page's indicators are link targets (`#source-<id>`,
// `#indicator-<id>`), every source name leads to its About entry, and the dataset list keeps its filters in the URL.

test('every source has an entry on About that its chip leads to', async ({ page }) => {
  const sources = published.catalog().sources;
  await page.goto('about');
  for (const s of sources) {
    await expect(page.locator(`#source-${s.id}`)).toHaveCount(1);
  }
  const first = sources[0];
  await page.goto(`about#source-${first.id}`);
  await expect(page.locator(`#source-${first.id}`)).toBeVisible();
  await expect(page.locator(`#source-${first.id}`)).toContainText(first.name);
});

test('a dataset page names its sources with a link to About, and its indicators are anchors', async ({
  page,
}) => {
  const dataset = published.catalog().datasets.find((d) => d.status !== 'failed')!;
  const indicator = dataset.indicators[0];
  await page.goto(`datasets/${dataset.id}#indicator-${indicator.id}`);
  await expect(page.locator(`#indicator-${indicator.id}`)).toHaveCount(1);
  // The old link opens the Indicators tab that holds the row (UX wave 3), keeping the fragment.
  await expect(page).toHaveURL(new RegExp(`\\?tab=indicators#indicator-${indicator.id}$`));
  await expect(page.locator(`#indicator-${indicator.id}`)).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Breadcrumb' })).toBeVisible();
  // Three or more sources are folded (ADR-0124): the dataset picked may have any number.
  const line = page.locator('lx-source-chip.title-sources');
  const more = line.locator('button.more');
  if (await more.isVisible()) {
    await more.click();
  }
  await line.locator('a.source').first().click();
  await expect(page).toHaveURL(/\/about#source-/);
  await expect(page.locator('[id^="source-"]').first()).toBeVisible();
});

test('the dataset list filters with chips, keeps them in the URL and clears them', async ({
  page,
}) => {
  await page.goto('datasets');
  const chip = page.locator('.chips .chip').first();
  await chip.click();
  await expect(chip).toHaveAttribute('aria-pressed', 'true');
  await expect(page).toHaveURL(/category=|level=|status=/);
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await expect(page).not.toHaveURL(/category=|level=|status=/);
  await audit(page);
});
