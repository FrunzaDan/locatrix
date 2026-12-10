import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { audit } from './axe';
import {
  buildEveryPlaceTab,
  expect,
  formatted,
  openPlaceTab,
  openPlaceTabOf,
  published,
  test,
} from './fixtures';

// Place-page sections (wave 15, ADR-0047 and ADR-0048): one section per top-level category with its sources, the
// county's values on a municipality's page labelled as the county's (with their source and a link), and "Two
// sources" from checks.json. Since 2026-12-09 each category is a tab of the page (`?tab=<category>`) and "Two
// sources" is in the "Data and sources" tab. Expected values come from the built files. Parts of a whole and the section notes are
// checked by serving the catalog with one dataset marked as a census table (the published data has none yet).

const DATA_DIR = join(__dirname, '..', 'dist', 'locatrix-web', 'browser', 'data');

interface CatalogFile {
  countries: { code: string; places?: { path: string; levels: string[] } }[];
  categories?: { id: string; name: string; parent?: string }[];
  datasets: {
    id: string;
    title: string;
    category: string;
    status: string;
    geoLevels: string[];
    sourceIds: string[];
    indicators: { id: string; name: string; decimals: number; unit: string }[];
  }[];
}

interface PlaceFile {
  id: string;
  level: string;
  datasets: { id: string; indicators: { id: string; latest?: { value: number } }[] }[];
}

interface ChecksFile {
  findings: {
    id: string;
    countryCode: string;
    title: string;
    level: string;
    a: { datasetId: string; period: string };
    b: { datasetId: string; period: string };
    tests: { places: { geoId: string }[] }[];
  }[];
}

const read = <T>(path: string): T => JSON.parse(readFileSync(join(DATA_DIR, path), 'utf8')) as T;
const catalog = () => read<CatalogFile>('catalog.json');
const places = () => catalog().countries[0]?.places ?? null;

function placeFile(level: string, id: string): PlaceFile | null {
  const files = places();
  const path = files ? join(files.path, level, `${id}.json`) : '';
  return files && existsSync(join(DATA_DIR, path)) ? read<PlaceFile>(path) : null;
}

/** The checks of the country at a level and the places they list. */
function listedAt(level: string): ChecksFile['findings'] {
  if (!existsSync(join(DATA_DIR, 'checks.json'))) {
    return [];
  }
  const code = catalog().countries[0]?.code;
  return read<ChecksFile>('checks.json').findings.filter(
    (f) => f.countryCode === code && f.level === level,
  );
}

const lists = (f: ChecksFile['findings'][number], id: string) =>
  f.tests.some((t) => t.places.some((p) => p.geoId === id));

/** The published datasets with a value in a place file. */
function datasetsIn(file: PlaceFile | null) {
  const ids = new Set(
    (file?.datasets ?? []).filter((d) => d.indicators.some((i) => i.latest)).map((d) => d.id),
  );
  return catalog().datasets.filter((d) => d.status !== 'failed' && ids.has(d.id));
}

/** The top-level categories of datasets, in catalog order (ADR-0047). */
function topCategories(datasets: readonly { category: string }[]): string[] {
  const categories = catalog().categories ?? [];
  const byId = new Map(categories.map((c) => [c.id, c] as const));
  const top = (id: string) => {
    const parent = byId.get(id)?.parent;
    return parent && byId.has(parent) && !byId.get(parent)?.parent ? parent : id;
  };
  const order = categories.map((c) => c.id);
  const rank = (id: string) => (order.indexOf(id) < 0 ? order.length : order.indexOf(id));
  return [...new Set(datasets.map((d) => top(d.category)))]
    .sort((a, b) => rank(a) - rank(b) || a.localeCompare(b))
    .map((id) => byId.get(id)?.name ?? id);
}

/** A municipality that a two-source check lists, in a county with a place file. */
function municipality() {
  for (const finding of listedAt('lau')) {
    for (const place of finding.tests.flatMap((t) => t.places)) {
      const entity = published.entities().find((e) => e.id === place.geoId);
      if (entity?.parentId && placeFile('lau', entity.id) && placeFile('nuts3', entity.parentId)) {
        return entity;
      }
    }
  }
  return published
    .entities()
    .find((e) => e.level === 'lau' && e.parentId && placeFile('nuts3', e.parentId));
}

/** A county a two-source check lists, else Cluj. */
function county() {
  const listed = listedAt('nuts3').flatMap((f) => f.tests.flatMap((t) => t.places));
  return (
    published.entities().find((e) => e.level === 'nuts3' && listed.some((p) => p.geoId === e.id)) ??
    published.entity('nuts3', 'Cluj')
  );
}

const exactly = (text: string) =>
  new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);

/** A category's section: one per category tab. */
const CATEGORY = '#place-tab-panels > div.tab-panel > section.lx-card.category';

/**
 * Each section has a heading of level 2, names its sources and has its tab, labelled with its name, in the same order;
 * returns the headings.
 */
async function sectionHeadings(page: Page): Promise<string[]> {
  const sections = page.locator(CATEGORY);
  const count = await sections.count();
  for (let i = 0; i < count; i++) {
    await expect(sections.nth(i).locator('.section-sources')).toContainText('Sources:');
    await expect(sections.nth(i).locator('.section-sources lx-source-attribution')).not.toBeEmpty();
  }
  const headings = (
    await page.locator(`${CATEGORY} > header.category-head h2`).allTextContents()
  ).map((t) => t.trim());
  const ids = await sections.evaluateAll((els) =>
    els.map((el) => el.getAttribute('aria-labelledby')!.replace('place-category-', '')),
  );
  const tabs = await Promise.all(
    ids.map(async (id) =>
      (await page.locator(`[data-testid="place-tabs"] a[data-tab="${id}"]`).textContent())!.trim(),
    ),
  );
  expect(tabs, 'a tab per category, named as its heading').toEqual(headings);
  return headings;
}

/** The two-source checks section lists each check of `place`, with both sources' attributions and periods. */
/** checks.json loads only when the Data tab opens or the page prints (owner Q5, wave 16; tabs 2026-12-09). */
async function expectNoChecksYet(page: Page): Promise<void> {
  const loaded = await page.evaluate(() =>
    performance.getEntriesByType('resource').some((e) => e.name.endsWith('/data/checks.json')),
  );
  expect(loaded, 'checks.json not loaded before the Data tab opens').toBe(false);
}

/**
 * Opens the Data tab and checks Two sources. `built`: every tab was built (`buildEveryPlaceTab`, as a print), which
 * also asks for checks.json, so the test checked it was not loaded before that (`expectNoChecksYet`).
 */
async function checkTwoSources(
  page: Page,
  level: string,
  id: string,
  { built = false }: { built?: boolean } = {},
): Promise<void> {
  const findings = listedAt(level).filter((f) => lists(f, id));
  if (!built) {
    await expectNoChecksYet(page);
  }
  await openPlaceTab(page, 'data');
  await expect
    .poll(() =>
      page.evaluate(() =>
        performance.getEntriesByType('resource').some((e) => e.name.endsWith('/data/checks.json')),
      ),
    )
    .toBe(true);
  const section = page.locator('section[aria-labelledby="place-two-sources"]');
  if (findings.length === 0) {
    await expect(section).toHaveCount(0);
    return;
  }
  await expect(section.getByRole('heading', { level: 2 })).toHaveText('Two sources');
  await expect(section.locator('article.check')).toHaveCount(findings.length);
  const first = findings[0];
  const article = section.locator('article.check').first();
  await expect(article.getByRole('heading', { level: 3 })).toHaveText(first.title);
  const sides = article.locator('dd');
  for (const [i, side] of [first.a, first.b].entries()) {
    const dataset = catalog().datasets.find((d) => d.id === side.datasetId)!;
    await expect(sides.nth(i)).toContainText(dataset.title);
    // The period as the app formats it ("2026-Q2" → "Q2 2026"): its year is always there.
    await expect(sides.nth(i)).toContainText(side.period.match(/\d{4}/)![0]);
    await expect(sides.nth(i).locator('lx-source-attribution')).toContainText(
      published.attribution(dataset.sourceIds[0]),
    );
  }
  await expect(article.locator('.why')).toContainText('Why they differ:');
  await expect(article.getByRole('link', { name: 'This check for every place' })).toHaveAttribute(
    'href',
    new RegExp(`/admin#${first.id}$`),
  );
}

test.describe('place-page sections', () => {
  // Big pages (tens of thousands of elements) with axe and keyboard walks: ~20-25 s alone, over 60 s under the full suite.
  test.slow();
  test.skip(() => places() === null, 'The built catalog lists no place files (ADR-0037).');

  test("a municipality's page: sections, the county's values labelled with their source, keyboard, axe", async ({
    page,
  }) => {
    const uat = municipality()!;
    const parent = published.entities().find((e) => e.id === uat.parentId)!;
    const own = datasetsIn(placeFile('lau', uat.id));
    const borrowed = datasetsIn(placeFile('nuts3', parent.id)).filter(
      (d) => !d.geoLevels.includes('lau'),
    );
    test.skip(borrowed.length === 0, 'No dataset is published for counties and not for UATs.');

    await page.goto(`places/${uat.id}`);
    await expect(page.locator('h1')).toHaveText(uat.name);
    await expectNoChecksYet(page);
    await buildEveryPlaceTab(page);
    await expect(page.locator(CATEGORY).first()).toBeAttached();
    // Wait for the county's values (its file loads after the place's own).
    await expect(page.locator('.values-table .from').first()).toBeAttached();
    expect(await sectionHeadings(page)).toEqual(topCategories([...own, ...borrowed]));

    // A county-only dataset: the county's value, labelled as the county's, its source named, never ranked.
    const dataset = borrowed[0];
    const countyFile = placeFile('nuts3', parent.id)!;
    const entry = countyFile.datasets.find((d) => d.id === dataset.id)!;
    const indicator = dataset.indicators.find((i) =>
      entry.indicators.some((e) => e.id === i.id && e.latest),
    )!;
    const latest = entry.indicators.find((e) => e.id === indicator.id)!.latest!;
    const table = page.locator('table.values-table').filter({
      has: page.locator('caption a', { hasText: exactly(dataset.title) }),
    });
    const row = table
      .locator('tbody tr')
      .filter({ has: page.locator('th .indicator-name', { hasText: exactly(indicator.name) }) });
    await expect(row).toHaveCount(1);
    const section = page.locator(CATEGORY).filter({ has: table });
    await openPlaceTabOf(page, table);
    await expect(row).toBeVisible();
    await expect(row.locator('.from')).toHaveText(`${parent.name}’s value`);
    await expect(row.locator('.from-sources')).toContainText(
      published.attribution(dataset.sourceIds[0]),
    );
    await expect(row.locator('td').first()).toContainText(
      formatted(latest.value, indicator.decimals),
    );
    await expect(row.locator('td').nth(3)).toHaveText('–');

    // The section with the county's value, then (in its tab) Two sources; the whole page: place-page.spec.ts (dark:
    // dark-mode.spec.ts).
    await audit(page, section);
    await checkTwoSources(page, 'lau', uat.id, { built: true });
    await audit(
      page,
      page.locator('section[aria-labelledby="place-two-sources"]'),
      page.locator('section[aria-labelledby="place-gaps"]'),
    );

    // Keyboard: from the dataset's link, Tab reaches the county's link and Enter opens the county's page.
    await page.goBack();
    await expect(row).toBeVisible();
    const link = row.locator('.from a');
    await table.locator('caption a').focus();
    for (let i = 0; i < 150 && !(await link.evaluate((a) => a === document.activeElement)); i++) {
      await page.keyboard.press('Tab');
    }
    await expect(link).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(new RegExp(`/places/${parent.id}$`));
    await expect(page.locator('h1')).toHaveText(parent.name);
  });

  test("a county's page: its own values by section with their sources, two sources, axe", async ({
    page,
  }) => {
    const place = county();
    const file = placeFile('nuts3', place.id);
    test.skip(!file, 'No place file for the county.');
    await page.goto(`places/${place.id}`);
    await expect(page.locator('h1')).toHaveText(place.name);
    await expectNoChecksYet(page);
    await buildEveryPlaceTab(page);
    await expect(page.locator(CATEGORY).first()).toBeAttached();
    expect(await sectionHeadings(page)).toEqual(topCategories(datasetsIn(file)));
    // The country is the reference, not an ancestor whose values are shown.
    await expect(page.locator('.values-table .from')).toHaveCount(0);
    // The first section in its tab, then Two sources in theirs; the whole page: place-page.spec.ts (dark:
    // dark-mode.spec.ts).
    const first = page.locator(CATEGORY).first();
    await openPlaceTabOf(page, first);
    await audit(page, first);
    await checkTwoSources(page, 'nuts3', place.id, { built: true });
    await audit(
      page,
      page.locator('section[aria-labelledby="place-two-sources"]'),
      page.locator('section[aria-labelledby="place-gaps"]'),
    );
  });

  test('parts of a whole make one full bar, with the section’s note once (catalog served with a census table)', async ({
    page,
  }) => {
    const uat = municipality()!;
    const file = placeFile('lau', uat.id)!;
    // A dataset of the municipality with a total and at least two more indicators with values.
    const hasValue = (datasetId: string, indicatorId: string) =>
      !!file.datasets
        .find((f) => f.id === datasetId)
        ?.indicators.some((e) => e.id === indicatorId && e.latest);
    const target = datasetsIn(file).find(
      (d) =>
        d.geoLevels.includes('lau') &&
        hasValue(d.id, d.indicators[0].id) &&
        d.indicators.filter((i) => hasValue(d.id, i.id)).length >= 3,
    );
    test.skip(!target, 'No dataset of the municipality has three indicators.');
    const [total, ...parts] = target!.indicators;
    await page.route('**/data/catalog.json', async (route) => {
      const response = await route.fetch();
      const served = (await response.json()) as CatalogFile;
      const dataset = served.datasets.find((d) => d.id === target!.id)!;
      dataset.indicators = dataset.indicators.map((i, n) => ({
        ...i,
        sensitivity: 'identity',
        ...(n > 0 ? { partOf: total.id } : {}),
      }));
      await route.fulfill({ response, json: served });
    });
    await page.goto(`places/${uat.id}`);
    await buildEveryPlaceTab(page);
    const table = page.locator('table.values-table').filter({
      has: page.locator('caption a', { hasText: exactly(target!.title) }),
    });
    await expect(table.locator('tbody tr')).toHaveCount(1);
    await expect(table.locator('tbody th .indicator-name')).toHaveText(total.name);
    // Sensitive: never ranked.
    await expect(table.locator('tbody td').nth(3)).toHaveText('–');
    const host = page.locator('lx-place-dataset').filter({ has: table });
    await expect(host.locator('.composition lx-composition-bar')).toHaveCount(1);
    await expect(host.locator('.composition lx-composition-bar figcaption')).toContainText(
      total.name,
    );
    const section = page.locator(CATEGORY).filter({ has: table });
    await openPlaceTabOf(page, table);
    await expect(host.locator('.composition lx-composition-bar')).toBeVisible();
    // The census note once; the section may also hold other sensitive datasets (elections, justice) with their notes.
    await expect(
      section.locator('.section-notes li', {
        hasText: exactly('Self-declared at the census; shown in full, not ranked.'),
      }),
    ).toHaveCount(1);
    // The parts have no rows of their own.
    for (const part of parts) {
      await expect(
        table.locator('tbody th .indicator-name', { hasText: exactly(part.name) }),
      ).toHaveCount(0);
    }
    // The section with the bar; the whole page: place-page.spec.ts (dark: dark-mode.spec.ts).
    await audit(page, section);
  });
});
