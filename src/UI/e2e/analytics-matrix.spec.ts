import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Download } from '@playwright/test';
import { audit } from './axe';
import { expect, param, published, test } from './fixtures';

// The correlation matrix, a sub-view of the Correlation (2D) tab (wave 20b, agent A3), and the PNG of the Groups strip
// chart. Expected values come from the published data: a cell is checked against `links.json`, whose n and ρ the
// build computed from the same observations; the forbidden pair is looked up in the catalog's sensitivities.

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
const PNG_SIGNATURE = '89504e470d0a1a0a';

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

test('the matrix at the municipality level with 12 indicators: bytes and time', async ({
  page,
}, info) => {
  const bytes = { files: 0, size: 0 };
  page.on('response', async (response) => {
    if (response.url().includes('/data/datasets/') && response.ok()) {
      bytes.files += 1;
      bytes.size += (await response.body().catch(() => Buffer.alloc(0))).length;
    }
  });
  const started = Date.now();
  await page.goto('analytics?tab=correlation&cview=matrix&mcat=demographics,labour&mlevel=lau');
  const table = page.locator('lx-matrix-panel').getByTestId('matrix-table');
  await expect(table.locator('tbody tr')).toHaveCount(12, { timeout: 60_000 });
  const elapsed = Date.now() - started;
  // Every pair of 12 indicators: 12 rows of 12 cells, each with text.
  await expect(table.locator('tbody tr').first().locator('td')).toHaveCount(12);
  const withRho = await table.locator('.cell-link .rho').count();
  expect(withRho).toBeGreaterThan(20);
  info.annotations.push({
    type: 'matrix-lau-12',
    description: `${elapsed} ms to the full grid; ${bytes.files} dataset files, ${(bytes.size / 1e6).toFixed(1)} MB (uncompressed bodies)`,
  });
  console.log(
    `matrix lau 12: ${elapsed} ms, ${bytes.files} files, ${(bytes.size / 1e6).toFixed(1)} MB`,
  );
});

test('a justice indicator against a civic one stays empty, with its reason in words', async ({
  page,
}) => {
  const sensitivity = (id: string): string | undefined =>
    (
      published.catalog().datasets.flatMap((d) => d.indicators.map((i) => ({ d, i }))) as {
        d: { id: string };
        i: { id: string; sensitivity?: string };
      }[]
    ).find((e) => `${e.d.id}/${e.i.id}` === id)?.i.sensitivity;
  const all = published
    .catalog()
    .datasets.filter((d) => d.geoLevels.includes('nuts3') && d.status === 'published')
    .flatMap((d) =>
      d.indicators
        // Categories have no order to rank, so the matrix does not offer them.
        .filter((i) => !i.categories)
        .map(
          (i) =>
            ({ key: `${d.id}/${i.id}`, s: (i as { sensitivity?: string }).sensitivity }) as const,
        ),
    );
  const justice = all.find((e) => e.s === 'justice');
  const civic = all.find((e) => e.s === 'civic');
  test.skip(!justice || !civic, 'the catalog has no justice and civic indicators at nuts3');
  expect(sensitivity(justice!.key)).toBe('justice');
  const dataset = (k: string): string => published.dataset(k.split('/')[0]).category;
  await page.goto(
    `analytics?tab=correlation&cview=matrix&mcat=${[...new Set([dataset(justice!.key), dataset(civic!.key)])].join(',')}&mlevel=nuts3&mind=${justice!.key},${civic!.key}`,
  );
  const table = page.locator('lx-matrix-panel').getByTestId('matrix-table');
  await expect(table.locator('.kind-forbidden')).toHaveCount(2);
  await expect(table.locator('.cell-link')).toHaveCount(0);
  await expect(table.locator('.kind-forbidden').first()).toContainText('never combined');
  await expect(page.locator('lx-matrix-panel .notes')).toContainText('never set against');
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

test('downloads the Groups strip chart as a PNG with title, credits and notes in its footer', async ({
  page,
}) => {
  await page.goto('analytics?tab=groups');
  const panel = page.locator('lx-groups-panel');
  await expect(panel.locator('lx-strip-chart canvas').first()).toBeVisible();
  const exporter = panel.locator('lx-image-export');
  await expect(exporter).toHaveAttribute('data-footer', /by /);
  const button = exporter.getByRole('button', { name: 'Download image' });
  await expect(button).toBeEnabled();
  const [download]: [Download, void] = await Promise.all([
    page.waitForEvent('download'),
    button.click(),
  ]);
  const file = readFileSync((await download.path())!);
  expect(download.suggestedFilename()).toBe('groups.png');
  expect(file.subarray(0, 8).toString('hex')).toBe(PNG_SIGNATURE);
  expect(file.readUInt32BE(20)).toBeGreaterThan(300);
  const footer = (await exporter.getAttribute('data-footer')) ?? '';
  expect(footer).toContain('Sources:');
  expect(footer).toContain('not a person');
});
