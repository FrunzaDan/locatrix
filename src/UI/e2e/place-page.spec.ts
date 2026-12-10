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
  placeTab,
  published,
  showEveryPlaceTab,
  test,
} from './fixtures';

// The place page (/places/:id, roadmap D1) reads one place's file (ADR-0037). Expected values come from the built
// files. The file tests skip themselves while the catalog lists no place files; the notice for a level without them
// is tested by serving the catalog without its `places`. Since 2026-12-09 the page is split into tabs (`?tab=<id>`):
// the Overview first, then Stands out, one per category, Around, and Data and sources.

const DATA_DIR = join(__dirname, '..', 'dist', 'locatrix-web', 'browser', 'data');

interface PlaceFile {
  id: string;
  name: string;
  level: string;
  parentId?: string;
  datasets: {
    id: string;
    indicators: { id: string; latest?: { period: string; value: number } }[];
  }[];
}

/** Where the catalog says the place files are, or null when it lists none. */
function placeFiles(): { path: string; levels: string[] } | null {
  return catalogFile().countries[0]?.places ?? null;
}

function catalogFile() {
  return JSON.parse(readFileSync(join(DATA_DIR, 'catalog.json'), 'utf8')) as {
    countries: { places?: { path: string; levels: string[] } }[];
    categories?: { id: string; name: string }[];
  };
}

function placeFile(level: string, id: string): PlaceFile {
  const files = placeFiles()!;
  const file = join(DATA_DIR, files.path, level, `${id}.json`);
  if (!existsSync(file)) {
    throw new Error(`No place file ${files.path}/${level}/${id}.json`);
  }
  return JSON.parse(readFileSync(file, 'utf8')) as PlaceFile;
}

const county = () => published.entity('nuts3', 'Cluj');
const municipality = () => {
  const countyId = county().id;
  return published
    .entities()
    .filter((e) => e.level === 'lau' && e.parentId === countyId)
    .sort((a, b) => a.name.localeCompare(b.name))[0];
};

/**
 * The first numeric value of the file whose dataset and indicator the catalog lists, with its catalog names (a
 * categorical indicator prints its label, checked in `traits.spec.ts`).
 */
function firstValue(file: PlaceFile) {
  for (const d of file.datasets) {
    const dataset = published
      .catalog()
      .datasets.find((c) => c.id === d.id && c.status !== 'failed');
    for (const i of d.indicators) {
      const indicator = dataset?.indicators.find((c) => c.id === i.id);
      if (dataset && indicator && !indicator.categories?.length && i.latest) {
        return { dataset, indicator, latest: i.latest };
      }
    }
  }
  throw new Error(`No value in the place file of ${file.id}`);
}

async function checkPlace(page: Page, level: string, id: string): Promise<void> {
  const file = placeFile(level, id);
  await page.goto(`places/${id}`);
  await expect(page.locator('h1')).toHaveCount(1);
  await expect(page.locator('h1')).toHaveText(file.name);
  // The Overview is the tab shown first.
  await expect(placeTab(page, 'overview').link).toHaveAttribute('aria-current', 'page');
  await expect(page.getByTestId('place-overview')).toBeVisible();
  await expect(
    page.getByRole('heading', { level: 2, name: 'Key values by category' }),
  ).toBeVisible();
  await buildEveryPlaceTab(page);

  const { dataset, indicator, latest } = firstValue(file);
  const exactly = (text: string) =>
    new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
  const table = page.locator('table.values-table').filter({
    has: page.locator('caption a', { hasText: exactly(dataset.title) }),
  });
  // The indicator's own name, not another whose name starts the same ("Area" and "Area in m²").
  const row = table
    .locator('tbody tr')
    .filter({ has: page.locator('th .indicator-name', { hasText: exactly(indicator.name) }) });
  await expect(row).toHaveCount(1);
  // The value is in its category's tab.
  await openPlaceTabOf(page, table);
  await expect(row).toBeVisible();
  await expect(row.locator('td').first()).toContainText(
    formatted(latest.value, indicator.decimals),
  );

  // Copy link copies the page's address, the tab included.
  await page.getByRole('button', { name: 'Copy link to this view' }).click();
  await expect(page.locator('mat-snack-bar-container')).toContainText('Link copied');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(page.url());

  const data = await openPlaceTab(page, 'data');
  await expect(data.getByRole('heading', { level: 2, name: 'Sources and licences' })).toBeVisible();
}

/**
 * axe over the whole page: every tab's panel shown at once (axe skips hidden ones). "Two sources" is there: its file
 * loaded when the Data tab opened (`checkPlace`).
 */
async function auditWholePage(page: Page): Promise<void> {
  const hide = await showEveryPlaceTab(page);
  await expect(page.locator('#place-tab-panels > div.tab-panel[hidden]')).toHaveCount(0);
  await audit(page);
  await hide();
}

test.describe('place page with place files', () => {
  test.use({ permissions: ['clipboard-read', 'clipboard-write'] });
  test.skip(
    () => placeFiles() === null,
    'The built catalog lists no place files (CountryInfo.places): they come with the places pipeline step (ADR-0037).',
  );

  test('a county shows its values from its place file', async ({ page }) => {
    // A ~47k-element page with every tab's panel shown: axe alone took ~146 s beside other workers (2026-12-09).
    test.setTimeout(360_000);
    await checkPlace(page, 'nuts3', county().id);
    // Its municipalities are listed and linked, in the Around tab.
    await openPlaceTab(page, 'around');
    const inside = page.locator('lx-place-children-table');
    await expect(inside.locator('caption')).toContainText(county().name);
    await expect(inside.locator('a').first()).toHaveAttribute('href', /\/places\//);
    await auditWholePage(page);
  });

  test('a municipality shows its values and links to its county', async ({ page }) => {
    test.setTimeout(360_000); // as above
    await checkPlace(page, 'lau', municipality().id);
    await auditWholePage(page);
    await page.locator('.parent a').click();
    await expect(page).toHaveURL(new RegExp(`/places/${county().id}$`));
    await expect(page.locator('h1')).toHaveText(county().name);
  });

  test('the Overview opens first; a category card opens its tab, and Back returns to the Overview', async ({
    page,
  }) => {
    const place = county();
    await page.goto(`places/${place.id}`);
    const overview = placeTab(page, 'overview');
    await expect(overview.link).toHaveAttribute('aria-current', 'page');
    await expect(overview.panel).toBeVisible();
    // Every tab has its panel, only the Overview's shown (the others are built when first opened).
    await expect(page.locator('#place-tab-panels > div.tab-panel:not([hidden])')).toHaveCount(1);
    await expect(
      overview.panel.locator('lx-place-overview-map canvas.maplibregl-canvas'),
    ).toBeVisible();
    const card = overview.panel.locator('article.card').first();
    await expect(card).toBeVisible();

    // The card's title opens the category's own page (UX wave 3); its foot opens the category's tab, named as the
    // catalog names the category.
    const id = (await card.getAttribute('aria-labelledby'))!.replace('place-overview-card-', '');
    const name = catalogFile().categories?.find((c) => c.id === id)?.name;
    expect(name, `category ${id} in the catalog`).toBeTruthy();
    await expect(card.getByRole('heading', { level: 3 })).toHaveText(name!);
    await expect(card.locator('a.card-title')).toHaveAttribute(
      'href',
      new RegExp(`/categories/${id}$`),
    );
    await card.locator('a.card-foot').click();
    await expect(page).toHaveURL(new RegExp(`/places/${place.id}\\?tab=${id}$`));
    const category = placeTab(page, id);
    await expect(category.link).toHaveAttribute('aria-current', 'page');
    await expect(category.link).toHaveText(name!);
    await expect(category.panel).toBeVisible();
    await expect(category.panel.getByRole('heading', { level: 2, name })).toBeVisible();
    await expect(overview.panel).toBeHidden();
    await expect(overview.link).not.toHaveAttribute('aria-current');

    // Back: the Overview again.
    await page.goBack();
    await expect(page).toHaveURL(new RegExp(`/places/${place.id}$`));
    await expect(overview.link).toHaveAttribute('aria-current', 'page');
    await expect(overview.panel).toBeVisible();
    await expect(category.panel).toBeHidden();

    // A link from before the tabs (`#place-category-<id>`) opens that tab and keeps its fragment.
    await page.goto(`places/${place.id}#place-category-${id}`);
    await expect(page).toHaveURL(
      new RegExp(`/places/${place.id}\\?tab=${id}#place-category-${id}$`),
    );
    await expect(category.link).toHaveAttribute('aria-current', 'page');
    await expect(category.panel).toBeVisible();
  });

  test('the Overview map has a period control: a step changes the period in its caption', async ({
    page,
  }) => {
    await page.goto(`places/${county().id}`);
    const map = placeTab(page, 'overview').panel.locator('lx-place-overview-map');
    await expect(map.locator('canvas.maplibregl-canvas')).toBeVisible();
    const back = map.getByRole('button', { name: 'Previous period' });
    // Only an indicator with more than one published period at this level has the control.
    if ((await back.count()) === 0) {
      return;
    }
    const caption = map.locator('.what');
    const before = await caption.innerText();
    await expect(back).toBeEnabled();
    await back.click();
    await expect(caption).not.toHaveText(before);
    await expect(map.getByRole('button', { name: 'Next period' })).toBeEnabled();
    await map.getByRole('button', { name: 'Next period' }).click();
    await expect(caption).toHaveText(before);
  });
});

test('without place files for the level, the page says so and links to the maps', async ({
  page,
}) => {
  await page.route('**/data/catalog.json', async (route) => {
    const response = await route.fetch();
    const catalog = (await response.json()) as { countries: { places?: unknown }[] };
    for (const country of catalog.countries) {
      delete country.places;
    }
    await route.fulfill({ response, json: catalog });
  });
  const place = county();
  await page.goto(`places/${place.id}`);
  await expect(page.locator('h1')).toHaveText(place.name);
  const notice = page.locator('.notice');
  await expect(notice.getByRole('heading', { level: 2 })).toHaveText(
    'Values not summarised here yet',
  );
  await expect(
    notice.getByRole('link', { name: `Open ${place.name} on God’s Eye` }),
  ).toHaveAttribute('href', new RegExp(`gods-eye\\?place=${place.id}$`));
  await expect(notice.getByRole('link', { name: `Open ${place.name} in Explore` })).toHaveAttribute(
    'href',
    new RegExp(`place=${place.id}`),
  );
  await expect(page.locator('table.values-table')).toHaveCount(0);
  // No place file, no tabs: the notice, then what is around the place.
  await expect(page.locator('lx-tab-bar:has([data-testid="place-tabs"])')).toHaveCount(0);
  await expect(page.locator('lx-place-representation')).toBeAttached();
  await audit(page);
});

test('a former id opens the current place and the address names it', async ({ page }) => {
  const entity = published
    .entities()
    .find((e) => (e as { formerIds?: string[] }).formerIds?.length);
  test.skip(!entity, 'The published geography has no former ids.');
  const former = (entity as unknown as { formerIds: string[] }).formerIds[0];
  await page.goto(`places/${former}`);
  await expect(page.locator('h1')).toHaveText(entity!.name);
  await expect(page).toHaveURL(new RegExp(`/places/${entity!.id}$`));
});

test('an unknown id says the place was not found', async ({ page }) => {
  await page.goto('places/NOT-A-PLACE');
  await expect(page.locator('h1')).toHaveText('Place not found');
  await expect(
    page.getByText('“NOT-A-PLACE” is not a place in the published geography.'),
  ).toBeVisible();
});
