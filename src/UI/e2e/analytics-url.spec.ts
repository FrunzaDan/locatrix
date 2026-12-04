import { expect, param, published, test } from './fixtures';

// Analytics keeps its state in the URL (utils/analytics-url-state.ts). Ids and periods come from the published data.

const GDP = 'ro-gdp-nuts3/gdp_per_inhabitant';
const UNEMPLOYMENT = 'ro-registered-unemployment/unemployment_rate';

/** Latest period with county values for an indicator key. */
function latestCountyPeriod(key: string): string {
  const [datasetId, indicatorId] = key.split('/');
  const counties = new Set(
    published
      .entities()
      .filter((e) => e.level === 'nuts3')
      .map((e) => e.id),
  );
  const periods = published
    .rows(datasetId)
    .filter((r) => r[0] === indicatorId && counties.has(r[1]))
    .map((r) => r[2])
    .sort();
  const latest = periods.at(-1);
  if (!latest) {
    throw new Error(`${key} has no county values in the published data`);
  }
  return latest;
}

test('a compare link restores the indicator and the places', async ({ page }) => {
  const timis = published.entity('nuts3', 'Timiș');
  const cluj = published.entity('nuts3', 'Cluj');
  await page.goto(`analytics?indicator=${UNEMPLOYMENT}&places=${timis.id},${cluj.id}`);
  const chips = page.locator('lx-compare-panel mat-chip-row');
  await expect(chips).toHaveCount(2);
  await expect(chips.nth(0)).toContainText('Timiș');
  await expect(chips.nth(1)).toContainText('Cluj');
  await expect(page.locator('lx-compare-panel lx-line-chart canvas')).toBeVisible();
  await expect.poll(() => param(page, 'tab')).toBe('compare');
  expect(param(page, 'indicator')).toBe(UNEMPLOYMENT);
  expect(param(page, 'places')).toBe(`${timis.id},${cluj.id}`);
  await expect(page.locator('lx-link-notice .link-notice')).toHaveCount(0);
});

test('a correlation link restores both axes and replaces a period without data', async ({
  page,
}) => {
  await page.goto(`analytics?tab=correlation&x=${GDP}&xperiod=1900&y=${UNEMPLOYMENT}`);
  await expect(page.getByRole('tab', { name: /Correlation \(2D\)/ })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(page.getByText('Pearson r', { exact: true })).toBeVisible();
  await expect.poll(() => param(page, 'xperiod')).toBe(latestCountyPeriod(GDP));
  expect(param(page, 'x')).toBe(GDP);
  expect(param(page, 'y')).toBe(UNEMPLOYMENT);
  expect(param(page, 'yperiod')).toBe(latestCountyPeriod(UNEMPLOYMENT));
  await expect(page.locator('lx-link-notice .link-notice')).toContainText(
    'has no county values for “1900”',
  );
});

test('unknown places and a list longer than six are trimmed with a message', async ({ page }) => {
  const counties = published
    .entities()
    .filter((e) => e.level === 'nuts3')
    .slice(0, 7);
  await page.goto(`analytics?places=NOPE,${counties.map((c) => c.id).join(',')}`);
  await expect(page.locator('lx-compare-panel mat-chip-row')).toHaveCount(6);
  const notice = page.locator('lx-link-notice .link-notice');
  await expect(notice).toContainText('Unknown place id left out: NOPE.');
  await expect(notice).toContainText(`left out: ${counties[6].name}.`);
  await expect
    .poll(() => param(page, 'places'))
    .toBe(
      counties
        .slice(0, 6)
        .map((c) => c.id)
        .join(','),
    );
  await notice.getByRole('button', { name: 'Dismiss' }).click();
  await expect(notice).toHaveCount(0);
});

test('changes replace the URL, and back returns to the previous link', async ({ page }) => {
  const timis = published.entity('nuts3', 'Timiș');
  const cluj = published.entity('nuts3', 'Cluj');
  await page.goto(`analytics?places=${timis.id}`);
  await expect(page.locator('lx-compare-panel mat-chip-row')).toHaveCount(1);
  await page.goto(`analytics?places=${timis.id},${cluj.id}`);
  await expect(page.locator('lx-compare-panel mat-chip-row')).toHaveCount(2);

  await page.getByRole('button', { name: `Remove ${cluj.name}` }).click();
  await expect.poll(() => param(page, 'places')).toBe(timis.id);
  await page.getByRole('tab', { name: /Correlation \(2D\)/ }).click();
  await expect.poll(() => param(page, 'tab')).toBe('correlation');

  // Neither the removal nor the tab switch added a history entry: back leaves the second link entirely.
  await page.goBack();
  await expect.poll(() => param(page, 'places')).toBe(timis.id);
  await expect.poll(() => param(page, 'tab')).toBe('compare');
  await expect(page.locator('lx-compare-panel mat-chip-row')).toHaveCount(1);
});

/** County periods of an indicator key, ascending. */
function countyPeriods(key: string): string[] {
  const [datasetId, indicatorId] = key.split('/');
  const counties = new Set(
    published
      .entities()
      .filter((e) => e.level === 'nuts3')
      .map((e) => e.id),
  );
  return [
    ...new Set(
      published
        .rows(datasetId)
        .filter((r) => r[0] === indicatorId && counties.has(r[1]))
        .map((r) => r[2]),
    ),
  ].sort();
}

test('a % change between two periods is computed in the browser and marked as computed', async ({
  page,
}) => {
  const periods = countyPeriods(GDP);
  const from = periods[0];
  const to = periods.at(-1)!;
  await page.goto(
    `analytics?tab=correlation&x=${GDP}&xfrom=${from}&xperiod=${to}&y=${UNEMPLOYMENT}&logy=1`,
  );
  const panel = page.locator('lx-correlation-panel');
  await expect(panel.locator('th').nth(1)).toContainText(`% change ${from}–${to} (computed)`);
  await expect(panel.locator('.reading-lines')).toContainText('computed by Locatrix');
  await expect(panel.locator('.reading-lines')).toContainText('On the log scale of Y');
  await expect.poll(() => param(page, 'xfrom')).toBe(from);
  expect(param(page, 'logy')).toBe('1');
  await expect(page.locator('lx-link-notice .link-notice')).toHaveCount(0);
});

test('a lag sets Y’s period from X’s and lists r for every feasible lag', async ({ page }) => {
  const population = 'ro-population-nuts3/population';
  const years = countyPeriods(GDP).filter((p) => countyPeriods(population).includes(p));
  const x = years.at(-2)!;
  await page.goto(`analytics?tab=correlation&x=${GDP}&xperiod=${x}&y=${population}&lag=1`);
  await expect(page.locator('lx-correlation-panel .lag-table tbody tr').first()).toBeVisible();
  await expect.poll(() => param(page, 'yperiod')).toBe(String(Number(x) + 1));
  expect(param(page, 'lag')).toBe('1');
  await expect(page.locator('lx-correlation-panel .lag-table tr.chosen')).toContainText('+1 year');
});

test('dots can be sized by population, with a key', async ({ page }) => {
  await page.goto(`analytics?tab=correlation&x=${GDP}&y=${UNEMPLOYMENT}&size=1`);
  await expect(page.locator('lx-correlation-panel .size-key')).toContainText('Dot area:');
  await expect.poll(() => param(page, 'size')).toBe('1');
  await expect(page.locator('lx-link-notice .link-notice')).toHaveCount(0);
});
