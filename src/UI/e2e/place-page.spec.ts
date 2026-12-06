import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { audit } from './axe';
import { expect, formatted, published, test } from './fixtures';

// The place page (/places/:id, roadmap D1) reads one place's file (ADR-0037). Expected values come from the built
// files. The file tests skip themselves while the catalog lists no place files; the notice for a level without them
// is tested by serving the catalog without its `places`.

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
  const catalog = JSON.parse(readFileSync(join(DATA_DIR, 'catalog.json'), 'utf8')) as {
    countries: { places?: { path: string; levels: string[] } }[];
  };
  return catalog.countries[0]?.places ?? null;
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
  await expect(page.getByRole('heading', { level: 2, name: 'Values by category' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: 'Sources and licences' })).toBeVisible();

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
  await expect(row.locator('td').first()).toContainText(
    formatted(latest.value, indicator.decimals),
  );

  // Copy link copies the page's address.
  await page.getByRole('button', { name: 'Copy link to this view' }).click();
  await expect(page.locator('mat-snack-bar-container')).toContainText('Link copied');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(page.url());

  await audit(page);
}

test.describe('place page with place files', () => {
  test.use({ permissions: ['clipboard-read', 'clipboard-write'] });
  test.skip(
    () => placeFiles() === null,
    'The built catalog lists no place files (CountryInfo.places): they come with the places pipeline step (ADR-0037).',
  );

  test('a county shows its values from its place file', async ({ page }) => {
    test.slow(); // a ~47k-element page, axe in light and dark: 43–51 s alone (2026-12-06), so 60 s fails under load
    await checkPlace(page, 'nuts3', county().id);
    // Its municipalities are listed and linked.
    const inside = page.locator('lx-place-children-table');
    await expect(inside.locator('caption')).toContainText(county().name);
    await expect(inside.locator('a').first()).toHaveAttribute('href', /\/places\//);
  });

  test('a municipality shows its values and links to its county', async ({ page }) => {
    test.slow(); // as above: 43–49 s alone
    await checkPlace(page, 'lau', municipality().id);
    await page.locator('.parent a').click();
    await expect(page).toHaveURL(new RegExp(`/places/${county().id}$`));
    await expect(page.locator('h1')).toHaveText(county().name);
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
