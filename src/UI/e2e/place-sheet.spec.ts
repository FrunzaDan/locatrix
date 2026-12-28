import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { audit } from './axe';
import { expect, formatted, published, test } from './fixtures';

// The printed summary of a place (view `one-page`, ADR-0104): sentences and tables from the place's own file, built only
// while the browser prints. Expected numbers are worked out here from the built files.

const DATA_DIR = join(__dirname, '..', 'dist', 'locatrix-web', 'browser', 'data');
const read = <T>(...path: string[]) =>
  JSON.parse(readFileSync(join(DATA_DIR, ...path), 'utf8')) as T;

interface Ref {
  readonly datasetId: string;
  readonly indicatorId: string;
}
interface PlaceFile {
  readonly datasets: readonly {
    readonly id: string;
    readonly periods: readonly string[];
    readonly indicators: readonly { readonly id: string; readonly values: readonly number[] }[];
  }[];
}
const people = read<{ views: { id: string; figures: { group?: string; refs: Ref[] }[] }[] }>(
  'content',
  'RO.json',
)
  .views.find((v) => v.id === 'one-page')!
  .figures.find((f) => f.group === 'people')!.refs[0];

/** The first and the latest number of registered people of a municipality, as its file publishes them. */
function registered(id: string) {
  const dataset = read<PlaceFile>('places', 'RO', 'lau', `${id}.json`).datasets.find(
    (d) => d.id === people.datasetId,
  )!;
  const { values } = dataset.indicators.find((i) => i.id === people.indicatorId)!;
  return { first: values[0], last: values.at(-1)!, year: dataset.periods.at(-1)! };
}

const sheet = (page: Page) => page.locator('lx-place-sheet');
const button = (page: Page) => page.getByTestId('place-print-sheet');

/** The A4 pages it prints on, with the margins of a browser's print dialog. */
async function pagesPrinted(page: Page): Promise<number> {
  const margin = { top: '10mm', bottom: '10mm', left: '10mm', right: '10mm' };
  const pdf = (await page.pdf({ format: 'A4', margin })).toString('latin1');
  return (pdf.match(/\/Type\s*\/Page\b(?!s)/g) ?? []).length;
}

/** Stands in for the browser's print dialog, which a test cannot see: keeps what would be on the paper. */
async function catchPrint(page: Page): Promise<() => Promise<string[]>> {
  await page.addInitScript(() => {
    const papers: string[] = [];
    Object.assign(window, { papers });
    window.print = () => {
      window.dispatchEvent(new Event('beforeprint'));
      papers.push(document.querySelector('lx-place-print')?.textContent ?? '');
      window.dispatchEvent(new Event('afterprint'));
    };
  });
  return () => page.evaluate(() => (window as unknown as { papers: string[] }).papers);
}

test('a village prints on at most two pages, from what the page has already loaded', async ({
  page,
  browserName,
}) => {
  const village = published.entity('lau', 'Biertan');
  const { first, last, year } = registered(village.id);
  let latest = Date.now();
  const heard = () => (latest = Date.now());
  page.on('request', heard);
  const map = page.waitForRequest(/\.pmtiles/);
  await page.goto(`places/${village.id}`);
  await expect(page.getByTestId('place-overview')).toBeVisible();
  // On a slow computer the network is idle before the map asks for its first tiles: they are not the print's.
  await map;
  await expect.poll(() => Date.now() - latest, { timeout: 30_000 }).toBeGreaterThan(2500);
  page.off('request', heard);
  await expect(sheet(page)).toHaveCount(0);

  const asked: string[] = [];
  page.on('request', (r) => asked.push(r.url()));
  await page.emulateMedia({ media: 'print' });
  const said = page.getByTestId('place-sheet-said');
  await expect(said).toContainText(`In ${year}, ${formatted(last, 0)} people are registered here`);
  await expect(said).toContainText(`(${formatted(first, 0)})`);
  for (const part of ['people', 'here', 'more', 'exams', 'budget', 'around', 'sources']) {
    await expect(page.getByTestId(`place-sheet-${part}`)).toBeVisible();
  }
  expect(asked).toEqual([]);
  if (browserName === 'chromium') {
    expect(await pagesPrinted(page)).toBeLessThanOrEqual(2);
  }

  await page.emulateMedia({ media: 'screen' });
  await expect(sheet(page)).toHaveCount(0);
});

test('the Overview says the same on screen, with what is counted and the sources', async ({
  page,
}) => {
  const village = published.entity('lau', 'Biertan');
  await page.setViewportSize({ width: 360, height: 780 });
  await page.goto(`places/${village.id}`);
  const card = page.getByTestId('place-in-short');
  const sentences = card.locator('li > p:first-child');
  await expect(sentences).toHaveCount(5);
  await expect(card.locator('.note')).toHaveCount(3);
  await expect(
    card.locator('lx-source-chip').locator('a.source, button.more').first(),
  ).toBeVisible();
  const box = (await card.boundingBox())!;
  expect(box.x + box.width).toBeLessThanOrEqual(360);
  await audit(page, card);
  const onScreen = await sentences.allTextContents();
  await page.emulateMedia({ media: 'print' });
  expect(await page.getByTestId('place-sheet-said').locator('li').allTextContents()).toEqual(
    onScreen,
  );
});

test('it reads in Romanian, on at most two pages', async ({ page, browserName }) => {
  const village = published.entity('lau', 'Biertan');
  const { last, year } = registered(village.id);
  await page.goto(`/ro/places/${village.id}`);
  await expect(button(page)).toHaveText(/Tipăriți un rezumat/);
  await expect(page.getByTestId('place-overview')).toBeVisible();
  await page.emulateMedia({ media: 'print' });
  await expect(page.getByTestId('place-sheet-said')).toContainText(
    `În ${year} au domiciliul aici ${last.toLocaleString('ro-RO')} de persoane`,
  );
  if (browserName === 'chromium') {
    expect(await pagesPrinted(page)).toBeLessThanOrEqual(2);
  }
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 360, height: 780 }, hasTouch: true, isMobile: true });

  test('the button prints the summary from any tab, by keyboard too', async ({ page }) => {
    const papers = await catchPrint(page);
    const village = published.entity('lau', 'Biertan');
    await page.goto(`places/${village.id}?tab=economy`);
    await expect(page.locator('section.lx-card.category').first()).toBeVisible();
    // The header's buttons are one row that scrolls sideways: the focus brings this one into sight, whole, and the page
    // itself never scrolls sideways.
    await button(page).focus();
    await expect
      .poll(async () => {
        const { x, width } = (await button(page).boundingBox())!;
        return x >= 0 && x + width <= 360;
      })
      .toBe(true);
    expect(await page.evaluate(() => window.scrollX)).toBe(0);
    const box = (await button(page).boundingBox())!;
    expect(box.height).toBeGreaterThanOrEqual(44);
    await button(page).press('Enter');
    const [paper, ...others] = await papers();
    expect(others).toEqual([]);
    expect(paper).toContain('people are registered here');
    // The address on paper is the place's own, not the tab's.
    expect(paper).toContain(`/en/places/${village.id}`);
    expect(paper).not.toContain('tab=economy');
    // Afterwards the tab is as it was.
    await expect(sheet(page)).toHaveCount(0);
    await expect(page.locator('section.lx-card.category').first()).toBeVisible();
  });
});

test('a place with several local budgets says so, one with a single budget too', async ({
  page,
}) => {
  for (const [name, words] of [
    ['Municipiul București', 'from all the local budgets here'],
    ['Biertan', 'from the local budget in'],
  ]) {
    await page.emulateMedia({ media: 'screen' });
    await page.goto(`places/${published.entity('lau', name).id}`);
    await expect(page.getByTestId('place-overview')).toBeVisible();
    await page.emulateMedia({ media: 'print' });
    await expect(page.getByTestId('place-sheet-said')).toContainText(words);
  }
});
