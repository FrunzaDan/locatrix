import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { audit } from './axe';
import { expect, param, published, test } from './fixtures';

// The "Links found" tab (ADR-0058) against the built links.json: every expected name, count and parameter comes from
// the file and the published catalog, never from literals.

interface Side {
  datasetId: string;
  indicatorId: string;
  period: string;
}
interface Link {
  x: Side;
  y: Side;
  n: number;
  spearmanRho: number;
  controls: { controlId: string; partialRho: number }[];
}
interface LevelFile {
  countryCode: string;
  level: string;
  indicatorsTested: number;
  pairsTested: number;
  pairsStrong: number;
  controls: { id: string; indicator: Side }[];
  links: Link[];
}

const levels = () =>
  (
    JSON.parse(
      readFileSync(
        join(__dirname, '..', 'dist', 'locatrix-web', 'browser', 'data', 'links.json'),
        'utf8',
      ),
    ) as { levels: LevelFile[] }
  ).levels.filter((l) => l.countryCode === 'RO');

const first = () => {
  const level = levels()[0];
  if (!level || level.links.length === 0) {
    throw new Error('links.json has no links for the country');
  }
  return level;
};

const name = (s: Side) =>
  published.dataset(s.datasetId).indicators.find((i) => i.id === s.indicatorId)!.name;

test('the tab lists the links of the coarsest level with their names, counts and caveat; axe passes', async ({
  page,
}) => {
  const level = first();
  await page.goto('analytics?tab=links');
  const panel = page.locator('lx-links-panel');
  await expect(panel.getByRole('heading', { name: 'Links found in the data' })).toBeVisible();
  await expect(panel).toContainText('not causes');
  const rows = panel.locator('li.row');
  await expect(rows).toHaveCount(Math.min(level.links.length, 25));
  const strongest = [...level.links].sort(
    (a, b) => Math.abs(b.spearmanRho) - Math.abs(a.spearmanRho),
  )[0];
  await expect(rows.first().locator('h4')).toContainText(name(strongest.x));
  await expect(rows.first().locator('h4')).toContainText(name(strongest.y));
  // The English build groups thousands with a comma (utils/format.ts).
  const count = (n: number) => n.toLocaleString('en-US');
  await expect(panel.locator('.counts')).toContainText(`${count(level.pairsTested)} pairs tested`);
  await expect(panel.locator('.counts')).toContainText(
    `${count(level.links.length)} kept in the file`,
  );
  await audit(page);
});

test('the filters are kept in the URL and restored from it', async ({ page }) => {
  const level = first();
  await page.goto('analytics?tab=links');
  const panel = page.locator('lx-links-panel');
  await expect(panel.locator('li.row').first()).toBeVisible();
  await panel.getByRole('checkbox', { name: 'Holds under the size and wealth controls' }).check();
  await expect.poll(() => param(page, 'lsurvive')).toBe('1');
  const category = published.dataset(level.links[0].x.datasetId).category;
  const chip = panel.locator('button.chip[aria-pressed]').first();
  await chip.click();
  await expect.poll(() => param(page, 'lcat')).not.toBeNull();
  expect(category).toBeTruthy();
  await page.reload();
  await expect(
    panel.getByRole('checkbox', { name: 'Holds under the size and wealth controls' }),
  ).toBeChecked();
  await expect(panel.locator('button.chip[aria-pressed="true"]')).toHaveCount(1);
});

test('a row opens Correlation (2D) with its indicators, periods and level', async ({ page }) => {
  const level = first();
  await page.goto('analytics?tab=links');
  const panel = page.locator('lx-links-panel');
  const row = panel.locator('li.row').first();
  const strongest = [...level.links].sort(
    (a, b) => Math.abs(b.spearmanRho) - Math.abs(a.spearmanRho),
  )[0];
  await row.getByRole('link', { name: 'Open in Correlation (2D)' }).click();
  await expect.poll(() => param(page, 'tab')).toBe('correlation');
  expect(param(page, 'x')).toBe(`${strongest.x.datasetId}/${strongest.x.indicatorId}`);
  expect(param(page, 'xperiod')).toBe(strongest.x.period);
  expect(param(page, 'y')).toBe(`${strongest.y.datasetId}/${strongest.y.indicatorId}`);
  expect(param(page, 'yperiod')).toBe(strongest.y.period);
  expect(param(page, 'level')).toBe(level.level);
  await expect(page.locator('lx-correlation-panel')).toBeVisible();
});

test('a row opens Correlation (3D) with the control as Z', async ({ page }) => {
  const level = first();
  await page.goto('analytics?tab=links');
  // The first row that offers the wealth control: a link whose side is the control itself (GDP at counties) has none.
  const openWithWealth = page.getByRole('link', { name: /^Open in 3D with Wealth/ });
  const row = page.locator('lx-links-panel li.row').filter({ has: openWithWealth }).first();
  await row.getByRole('link', { name: /^Open in 3D with Wealth/ }).click();
  await expect.poll(() => param(page, 'tab')).toBe('correlation3d');
  const wealth = level.controls.find((c) => c.id === 'wealth')!.indicator;
  expect(param(page, 'z')).toBe(`${wealth.datasetId}/${wealth.indicatorId}`);
  expect(param(page, 'zperiod')).toBe(wealth.period);
});
