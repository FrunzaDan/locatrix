import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, mapReady, published, test } from './fixtures';

// Indicator descriptions are not in the core catalog (ADR-0044): they are in catalog-details.json and, per dataset, in
// catalog-descriptions/ (wave 15 amendment). Explore loads only its dataset's descriptions file after its first paint;
// the dataset page reads the details it loads anyway. Expected texts come from the published files.

const DATA_DIR = join(__dirname, '..', 'dist', 'locatrix-web', 'browser', 'data');
const json = <T>(path: string): T => JSON.parse(readFileSync(join(DATA_DIR, path), 'utf8')) as T;

interface Details {
  datasets: { id: string; indicators?: { id: string; description: string }[] }[];
}

/** The first dataset with a described indicator, and that description. */
function described(): { datasetId: string; indicatorId: string; description: string } {
  for (const d of json<Details>('catalog-details.json').datasets) {
    const indicator = d.indicators?.find((i) => i.description.length > 0);
    if (indicator && published.dataset(d.id).geoLevels.includes('nuts3')) {
      return { datasetId: d.id, indicatorId: indicator.id, ...indicator };
    }
  }
  throw new Error('No described indicator in catalog-details.json');
}

/** The Romanian text of an English catalog text: the core part, else the details part, else the English. */
function romanian(text: string): string {
  const core = json<{ texts: Record<string, string> }>('catalog-texts/ro.json').texts;
  const details = json<{ texts: Record<string, string> }>('catalog-texts/ro.details.json').texts;
  return core[text] ?? details[text] ?? text;
}

test('the core catalog has no indicator description', () => {
  const core = readFileSync(join(DATA_DIR, 'catalog.json'), 'utf8');
  const catalog = JSON.parse(core) as { datasets: { indicators: Record<string, unknown>[] }[] };
  expect(catalog.datasets.flatMap((d) => d.indicators).some((i) => 'description' in i)).toBe(false);
});

test("Explore shows the indicator description from its dataset's file, not the details, in English and Romanian", async ({
  page,
}) => {
  const { datasetId, indicatorId, description } = described();
  const details: string[] = [];
  const descriptions: string[] = [];
  page.on('request', (r) => {
    const path = new URL(r.url()).pathname;
    if (path.includes('catalog-details') || path.includes('.details.json')) details.push(path);
    if (path.includes('/catalog-descriptions/')) descriptions.push(path);
  });

  await page.goto(`explore?dataset=${datasetId}&indicator=${indicatorId}&level=nuts3`);
  await mapReady(page);
  await expect(page.locator('aside lx-indicator-description')).toHaveText(description);
  expect(descriptions).toEqual([`/data/catalog-descriptions/${datasetId}.json`]);

  descriptions.length = 0;
  await page.goto(`../ro/explore?dataset=${datasetId}&indicator=${indicatorId}&level=nuts3`);
  await mapReady(page);
  await expect(page.locator('aside lx-indicator-description')).toHaveText(romanian(description));
  expect(descriptions.sort()).toEqual([
    `/data/catalog-descriptions/${datasetId}.json`,
    `/data/catalog-descriptions/${datasetId}.ro.json`,
  ]);
  expect(details).toEqual([]);
});

test('the dataset page lists each indicator with its description and keeps its sources', async ({
  page,
}) => {
  const { datasetId, indicatorId, description } = described();
  const descriptions: string[] = [];
  page.on(
    'request',
    (r) => r.url().includes('/catalog-descriptions/') && descriptions.push(r.url()),
  );
  // The indicators table is on the dataset page's Indicators tab (UX wave 3).
  await page.goto(`datasets/${datasetId}?tab=indicators`);
  // The sources the dataset names are still listed (they are in the core; the details add the files read).
  for (const sourceId of published.dataset(datasetId).sourceIds) {
    await expect(page.locator('main')).toContainText(published.attribution(sourceId));
  }
  const name = published.dataset(datasetId).indicators.find((i) => i.id === indicatorId)!.name;
  const cell = page.locator('td', {
    has: page.locator('.ind-name').getByText(name, { exact: true }),
  });
  await expect(cell.first().locator('lx-indicator-description')).toHaveText(description);
  // The page reads the details it loads anyway, not a descriptions file.
  expect(descriptions).toEqual([]);
});
