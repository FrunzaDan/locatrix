import { audit } from './axe';
import { expect, param, published, test } from './fixtures';

// Compare tab, Ranks view (wave 17, agent R): ranks of the compared places over the years, movers, play, table.
// Ids and periods come from the published data.

const UNEMPLOYMENT = 'ro-registered-unemployment/unemployment_rate';

function open(page: import('@playwright/test').Page) {
  const timis = published.entity('nuts3', 'Timiș');
  const cluj = published.entity('nuts3', 'Cluj');
  return page.goto(`analytics?indicator=${UNEMPLOYMENT}&places=${timis.id},${cluj.id}`);
}

test('the Ranks view shows rank per period, who moved, a table and passes axe', async ({
  page,
}) => {
  await open(page);
  const panel = page.locator('lx-compare-panel');
  await expect(panel.locator('lx-line-chart canvas')).toBeVisible();
  const ranks = panel.getByRole('button', { name: 'Ranks', exact: true });
  await expect(ranks).toHaveAttribute('aria-pressed', 'false');
  await ranks.click();
  // The pressed state is there at once; the chart follows once every place of the level is read.
  await expect(ranks).toHaveAttribute('aria-pressed', 'true');
  await expect(panel.locator('lx-rank-chart canvas')).toBeVisible();
  await expect(panel.locator('lx-line-chart')).toHaveCount(0);

  await expect(panel.locator('.rank-note')).toContainText('Rank 1 is the');
  const movers = panel.locator('.mover');
  await expect(movers).toHaveCount(2);
  await expect(movers.first()).toContainText(/(Up|Down) \d+ places?|No change in rank/);
  // Each place's move names its first and last period and the places ranked.
  await expect(movers.first().locator('.mover-span')).toContainText(
    /rank \d+ of \d+ in .* to rank/,
  );

  const rows = panel.locator('tbody tr');
  expect(await rows.count()).toBeGreaterThan(1);
  await expect(rows.first().locator('td').first()).toHaveText(
    /^\s*\d+ of \d+(, (Up|Down) \d+ places?)?\s*$/,
  );
  await expect(panel.getByRole('link', { name: /Timiș/ }).first()).toBeVisible();

  await audit(page);
  // Back to values: the line chart returns, the table has values.
  await panel.getByRole('button', { name: 'Values', exact: true }).click();
  await expect(panel.locator('lx-line-chart canvas')).toBeVisible();
  await expect(panel.locator('lx-rank-chart')).toHaveCount(0);
});

test('Play reveals the periods one at a time and can be paused; keyboard reaches the switch', async ({
  page,
}) => {
  await open(page);
  const panel = page.locator('lx-compare-panel');
  const ranks = panel.getByRole('button', { name: 'Ranks', exact: true });
  await expect(ranks).toBeVisible();
  await ranks.focus();
  await page.keyboard.press('Enter');
  await expect(panel.locator('lx-rank-chart canvas')).toBeVisible();
  const play = panel.locator('.play button').first();
  await expect(play).toContainText(/Play|Next period/);
  if (((await play.textContent()) ?? '').includes('Play')) {
    await play.click();
    await expect(play).toContainText('Pause');
    await expect(panel.locator('p.lx-visually-hidden')).toContainText('Showing up to');
    await play.click();
    await expect(play).toContainText('Play');
    await expect(panel.getByRole('button', { name: 'Show all periods' })).toBeVisible();
    await panel.getByRole('button', { name: 'Show all periods' }).click();
    await expect(panel.getByRole('button', { name: 'Show all periods' })).toHaveCount(0);
  }
  // The link keeps its other parameters (the view is not in the URL).
  expect(param(page, 'indicator')).toBe(UNEMPLOYMENT);
});

test('an indicator that is not ranked has no Ranks switch and says why', async ({ page }) => {
  // Election turnout is civic data (ADR-0048): shown, never ranked.
  const sensitive = 'ro-turnout-local/turnout';
  await page.goto(`analytics?indicator=${sensitive}`);
  const panel = page.locator('lx-compare-panel');
  await expect(panel.locator('lx-line-chart, table').first()).toBeVisible();
  await expect(panel.locator('.rank-why')).toContainText('Ranks are not shown for this indicator');
  await expect(panel.getByRole('button', { name: 'Ranks', exact: true })).toHaveCount(0);
});
