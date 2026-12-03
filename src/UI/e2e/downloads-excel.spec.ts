import { expect, formatted, published, test } from './fixtures';

// Excel opens at most 1,048,576 rows (utils/export.ts EXCEL_MAX_ROWS): a dataset CSV longer than that is flagged next
// to its button, with Excel-sized parts that each keep the credits (ADR-0025 amendment). Counts come from the catalog.
const EXCEL_MAX_ROWS = 1_048_576;
const datasets = [...published.catalog().datasets]
  .map((d) => d as typeof d & { observationCount: number })
  .sort((a, b) => b.observationCount - a.observationCount);

test('warns when a dataset CSV has more rows than Excel opens and offers parts that fit', async ({
  page,
}) => {
  const largest = datasets[0];
  test.skip(largest.observationCount < EXCEL_MAX_ROWS, 'No published dataset exceeds Excel today');
  await page.goto(`datasets/${largest.id}`);
  const warning = page.locator('#csv-excel-warning');
  await expect(warning).toContainText(`at most ${formatted(EXCEL_MAX_ROWS, 0)} rows`);
  await expect(page.getByRole('button', { name: 'CSV', exact: true })).toHaveAttribute(
    'aria-describedby',
    'csv-excel-warning',
  );
  const parts = page.locator('.excel-parts button');
  const count = Math.ceil(largest.observationCount / EXCEL_MAX_ROWS);
  await expect(parts.first()).toHaveAccessibleName(new RegExp(`^CSV part 1 of \\d+, rows 1 to `));
  expect(await parts.count()).toBeGreaterThanOrEqual(count);
});

test('says nothing about Excel for a dataset CSV that fits', async ({ page }) => {
  const smallest = datasets.at(-1)!;
  await page.goto(`datasets/${smallest.id}`);
  await expect(page.getByRole('button', { name: 'CSV', exact: true })).toBeEnabled();
  await expect(page.locator('.excel-note')).toHaveCount(0);
});
