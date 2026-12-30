import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { audit } from './axe';
import { expect, param, published, test } from './fixtures';

// The correlation matrix, a sub-view of the Correlation (2D) tab (wave 20b, agent A3). Expected values come from the published data: a cell is checked against `links.json`, whose n and ρ the
// build computed from the same observations. The pairs never combined (ADR-0048): matrix-panel.component.spec.ts.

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
}

const LINKS = JSON.parse(
  readFileSync(
    join(__dirname, '..', 'dist', 'locatrix-web', 'browser', 'data', 'links.json'),
    'utf8',
  ),
) as { levels: { countryCode: string; level: string; links: Link[] }[] };

const key = (s: Side): string => `${s.datasetId}/${s.indicatorId}`;

/**
 * The strongest build link at a level with both sides of one year: the matrix set to that year (`mperiod`) shows the
 * same two periods. At its latest years it may not, as a link is of the closest years its sides have (ADR-0101).
 */
function firstLink(level: string): Link {
  const link = LINKS.levels
    .find((l) => l.level === level)!
    .links.find((l) => l.x.period.slice(0, 4) === l.y.period.slice(0, 4))!;
  expect(link).toBeTruthy();
  return link;
}

test('a cell shows the ρ and n of the pair, marks what the build found, and opens the 2D chart', async ({
  page,
}) => {
  const link = firstLink('nuts3');
  const categories = [
    ...new Set([link.x, link.y].map((s) => published.dataset(s.datasetId).category)),
  ];
  await page.goto(
    `analytics?tab=correlation&cview=matrix&mcat=${categories.join(',')}&mlevel=nuts3&mperiod=${link.x.period.slice(0, 4)}&mind=${key(link.x)},${key(link.y)}`,
  );
  const panel = page.locator('lx-matrix-panel');
  const table = panel.getByTestId('matrix-table');
  await expect(table).toBeVisible();
  // Two indicators: a 2 × 2 grid; the off-diagonal cell carries ρ and n as text, and is the build's.
  const cell = table.locator('.cell-link').first();
  await expect(cell).toContainText('also in “Links found”');
  const rho = (await cell.locator('.rho').textContent())!.trim();
  const n = (await cell.locator('.n').textContent())!.trim();
  expect(Number(rho.replace(',', '.'))).toBeCloseTo(link.spearmanRho, 2);
  expect(n.replace(/\D/g, '')).toBe(String(link.n));
  // The key and the notes are words; the table of indicators names each source.
  await expect(panel.locator('.notes')).toContainText('ecological');
  await expect(panel.locator('.indicators lx-source-chip').first()).toBeVisible();
  await audit(page);
  // The cell opens that pair: matrix keys stay, the view switches to the chart.
  await cell.click();
  await expect.poll(() => param(page, 'cview')).toBeNull();
  expect(param(page, 'tab')).toBe('correlation');
  expect(param(page, 'level')).toBe('nuts3');
  expect([param(page, 'x'), param(page, 'y')].sort()).toEqual([key(link.x), key(link.y)].sort());
  await expect(page.locator('lx-correlation-panel lx-scatter-chart').first()).toBeVisible();
});

test('the switch toggles between the chart and the matrix and keeps the other keys', async ({
  page,
}) => {
  await page.goto('analytics?tab=correlation');
  await expect(page.locator('lx-correlation-panel')).toBeVisible();
  await page.getByRole('radio', { name: 'Matrix of many' }).click();
  await expect(page.locator('lx-matrix-panel')).toBeVisible();
  await expect.poll(() => param(page, 'cview')).toBe('matrix');
  await expect.poll(() => param(page, 'mlevel')).not.toBeNull();
  await page.getByRole('radio', { name: 'Two indicators' }).click();
  await expect(page.locator('lx-correlation-panel')).toBeVisible();
  await expect.poll(() => param(page, 'cview')).toBeNull();
});
