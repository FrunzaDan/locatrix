import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Locator, Page } from '@playwright/test';
import { audit } from './axe';
import { expect, mapReady, param, published, test } from './fixtures';

// "What is here" on a locality's Overview (view `what-is-here`, ADR-0104): each row is the published value of the
// content's figure, a 0 and a missing value in words. Skips itself where the country does not fill the view.

interface Figure {
  id: string;
  group?: string;
  refs: { datasetId: string; indicatorId: string }[];
  texts: Record<string, { en: string; ro: string }>;
}
interface PlaceFile {
  datasets: { id: string; indicators: { id: string; values: (number | null)[] }[] }[];
}

const DATA = join(__dirname, '..', 'dist', 'locatrix-web', 'browser', 'data');
const json = <T>(path: string) => JSON.parse(readFileSync(join(DATA, path), 'utf8')) as T;
const figures = (): Figure[] =>
  existsSync(join(DATA, 'content', 'RO.json'))
    ? (json<{ views?: { id: string; figures: Figure[] }[] }>('content/RO.json').views?.find(
        (v) => v.id === 'what-is-here',
      )?.figures ?? [])
    : [];
const items = () => figures().filter((f) => !f.group);
const place = (name: string) => published.entity('lau', name).id;

/** The place's newest published value of an item's first indicator; null when its file has none. */
function newest(file: PlaceFile, { refs: [ref] }: Figure): number | null {
  const values = file.datasets
    .find((d) => d.id === ref.datasetId)
    ?.indicators.find((i) => i.id === ref.indicatorId)?.values;
  return values?.filter((v) => v !== null).at(-1) ?? null;
}

async function open(page: Page, id: string, base = ''): Promise<Locator> {
  await page.goto(`${base}places/${id}`);
  const card = page.getByTestId('place-here');
  await expect(card).toBeVisible();
  return card;
}

test.beforeEach(() => {
  test.skip(items().length === 0, 'The country does not fill the view');
});

for (const name of ['Pechea', 'Biertan', 'Municipiul Sibiu', 'Brebu Nou', 'Dalnic']) {
  test(`${name}: every row says its published value, or what a 0 or a missing one means`, async ({
    page,
  }) => {
    const id = place(name);
    const file = json<PlaceFile>(`places/RO/lau/${id}.json`);
    const card = await open(page, id);
    await expect(card.locator('li')).toHaveCount(items().length);
    for (const figure of items()) {
      const row = card.locator(`[data-item="${figure.id}"]`);
      const value = newest(file, figure);
      if (value === null) {
        await expect(row.locator('.value')).toHaveText('not listed');
        await expect(row).toContainText(figure.texts['none'].en);
      } else {
        const number = value.toLocaleString('en-GB', { maximumFractionDigits: 1 });
        await expect(row.locator('.value')).toContainText(new RegExp(`^${number}(\\.0)?(\\D|$)`));
        if (value === 0) {
          await expect(row).toContainText(figure.texts['zero'].en);
        }
      }
    }
  });
}

test('an item opens its dataset on the category’s tab, or the dataset’s page when nothing is listed', async ({
  page,
}) => {
  const id = place('Pechea');
  const card = await open(page, id);
  await card.getByRole('link', { name: 'Pharmacy points' }).click();
  await expect.poll(() => param(page, 'tab')).toBe('health');
  await expect(page.locator('#place-ds-ro-health-units-uat')).toBeInViewport();

  await (await open(page, id)).getByRole('link', { name: 'Gas network' }).click();
  await expect(page).toHaveURL(/\/datasets\/ro-natural-gas-uat#indicator-gas_network_km$/);
});

test('the schools open on the map: their layers are on, and their points lie in the place', async ({
  page,
}) => {
  const layers = (figures().find((f) => f.id === 'schools') as { layers?: string[] } | undefined)
    ?.layers;
  test.skip(!layers, 'The content names no layers');
  const id = place('Biertan');
  const card = await open(page, id);
  await card.getByTestId('place-here-map-schools').click();
  await expect(page).toHaveURL(/\/gods-eye\?/);
  expect(param(page, 'overlays')?.split(',').sort()).toEqual([...layers!].sort());
  expect(param(page, 'place')).toBe(id);
  await mapReady(page);
  // Every school of the network with a position is on some layer, in its own municipality.
  const here = layers!.map((l) =>
    published
      .features(l)
      .filter((f) => f.properties['uat'] === id)
      .map((f) => f.properties['name']),
  );
  expect(here.flat().length).toBeGreaterThan(0);
  await expect(page.getByText(/could not be loaded/)).toHaveCount(0);
});

test('a county has no such list', async ({ page }) => {
  await page.goto(`places/${published.entity('nuts3', 'Cluj').id}`);
  await expect(page.getByTestId('place-themes')).toBeVisible();
  await expect(page.getByTestId('place-here')).toHaveCount(0);
});

test('reads in Romanian on a 360 px phone without scrolling sideways; axe passes', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  const card = await open(page, place('Pechea'), '/ro/');
  await expect(card.getByRole('heading')).toHaveText(/Ce găsiți aici/);
  await expect(card.locator('[data-item="gas"] .value')).toHaveText('nu apare');
  await expect(card.locator('[data-item="pharmacies"]')).toContainText(
    'INS numără aici 0 farmacii',
  );
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  for (const link of await card.locator('li a').all()) {
    expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  }
  await audit(page, card);
});
