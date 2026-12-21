import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { audit } from './axe';
import { expect, formatted, published, test } from './fixtures';

// Two-source checks (ADR-0042) against the real built data: the dashboard's "Data checks" tile and the "Two sources"
// section of Data operations. Every expected text and count comes from the published checks.json, never typed in.

interface Finding {
  id: string;
  countryCode: string;
  title: string;
  level: string;
  a: { datasetId: string; indicatorId: string; period: string };
  b: { datasetId: string; indicatorId: string; period: string; plus?: string[] };
  tests: { test: string; count: number; places: { geoId: string; a?: number; b?: number }[] }[];
}

const checks = () =>
  JSON.parse(
    readFileSync(
      join(__dirname, '..', 'dist', 'locatrix-web', 'browser', 'data', 'checks.json'),
      'utf8',
    ),
  ) as { findings: Finding[]; texts?: Record<string, Record<string, string>> };

const findings = () => checks().findings.filter((f) => f.countryCode === 'RO');

/** The schools check: the ministry's school network against OpenStreetMap's schools and kindergartens. */
const schools = () => {
  const found = findings().find(
    (f) => f.a.datasetId === 'ro-school-network' && f.b.datasetId === 'ro-osm-schools',
  );
  if (!found) {
    throw new Error(
      'checks.json has no schools finding (ro-school-network against ro-osm-schools)',
    );
  }
  return found;
};

const listed = (f: Finding) => new Set(f.tests.flatMap((t) => t.places.map((p) => p.geoId))).size;

test('the dashboard tile lists every finding with its places and both periods, and links to Data operations', async ({
  page,
}) => {
  await page.goto('dashboard');
  const tile = page.locator('lx-data-checks-tile');
  await expect(tile.getByRole('heading', { name: 'Data checks' })).toBeVisible();
  await expect(tile.locator('li')).toHaveCount(findings().length);
  const f = schools();
  const item = tile.locator('li', { hasText: f.title });
  await expect(item.locator('.meta')).toHaveText(
    `${formatted(listed(f), 0)} places listed · ${f.a.period} · ${f.b.period}`,
  );
  await item.getByRole('link', { name: f.title }).click();
  await expect(page).toHaveURL(new RegExp(`/en/admin#${f.id}$`));
  await expect(page.locator(`article#${f.id} h3`)).toHaveText(f.title);
});

test('Data operations lists the schools finding with both periods, a table per test and place links; axe passes', async ({
  page,
}) => {
  const f = schools();
  await page.goto('admin');
  await expect(page.getByText('Sources and licences')).toBeVisible();
  await expect(page.getByText('ro-education-per-capita').first()).toBeVisible();
  const section = page.locator('section#two-sources');
  await expect(section.getByRole('heading', { name: 'Two sources', level: 2 })).toBeVisible();
  await expect(section.locator('article.finding')).toHaveCount(findings().length);
  const article = section.locator(`article#${f.id}`);
  await expect(article.locator('h3')).toHaveText(f.title);
  const sides = article.locator('.sides dd');
  await expect(sides.nth(0)).toContainText(`period ${f.a.period}`);
  await expect(sides.nth(0)).toContainText(published.dataset(f.a.datasetId).title);
  await expect(sides.nth(1)).toContainText(`period ${f.b.period}`);
  const osm = published.dataset(f.b.datasetId);
  for (const id of [f.b.indicatorId, ...(f.b.plus ?? [])]) {
    await expect(sides.nth(1)).toContainText(osm.indicators.find((i) => i.id === id)!.name);
  }

  // One heading per test with its count; a table (first 20 places by name) for each test that found places.
  const headings = article.locator('h4');
  await expect(headings).toHaveCount(f.tests.length);
  const bAbove = f.tests.find((t) => t.test === 'b-above-a')!;
  await expect(headings.nth(f.tests.indexOf(bAbove))).toContainText(
    `Places where source B counts more than source A: ${formatted(bAbove.count, 0)} places`,
  );
  const tables = article.locator('table');
  await expect(tables).toHaveCount(f.tests.filter((t) => t.count > 0).length);
  const table = tables.nth(f.tests.filter((t) => t.count > 0).indexOf(bAbove));
  await expect(table.locator('thead')).toContainText(`Source A, ${f.a.period}`);
  await expect(table.locator('thead')).toContainText(`Source B, ${f.b.period}`);
  await expect(table.locator('tbody tr')).toHaveCount(Math.min(20, bAbove.count));

  // Each row: the place's name linking to its page, then both published values.
  const row = table.locator('tbody tr').first();
  const name = (await row.locator('a').textContent())!.trim();
  const place = bAbove.places.find(
    (p) => published.entities().find((e) => e.id === p.geoId)?.name === name,
  )!;
  await expect(row.locator('a')).toHaveAttribute('href', `/en/places/${place.geoId}`);
  await expect(row.locator('td')).toHaveText([formatted(place.a!, 0), formatted(place.b!, 0)]);

  // The rest on request, by keyboard.
  const more = article.getByRole('button', {
    name: `Show all ${formatted(bAbove.count, 0)} places`,
  });
  await more.focus();
  await page.keyboard.press('Enter');
  await expect(table.locator('tbody tr')).toHaveCount(bAbove.count);
  await expect(article.getByRole('button', { name: 'Show fewer places' })).toHaveAttribute(
    'aria-expanded',
    'true',
  );
  await audit(page);
});

test('the Romanian Data operations page shows the findings in Romanian', async ({ page }) => {
  const f = schools();
  const title = checks().texts?.['ro']?.[f.title];
  expect(title, 'checks.json translates the schools title').toBeTruthy();
  await page.goto('/ro/admin');
  await expect(page.locator(`article#${f.id} h3`)).toHaveText(title!);
  await expect(page.locator(`article#${f.id} .sides dd`).first()).toContainText(
    `perioada ${f.a.period}`,
  );
});
