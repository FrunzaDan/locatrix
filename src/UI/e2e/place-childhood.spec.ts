import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Locator, Page } from '@playwright/test';
import { audit } from './axe';
import { expect, param, published, test } from './fixtures';

// "The climate of your childhood" (view `childhood`, ADR-0104): both averages are worked out here again from the place's
// published yearly values. Skips itself where the country does not fill the view.

interface Figure {
  id: string;
  refs: { datasetId: string; indicatorId: string }[];
}
interface PlaceFile {
  datasets: {
    id: string;
    periods: string[];
    indicators: { id: string; values: (number | null)[] }[];
  }[];
}

const DATA = join(__dirname, '..', 'dist', 'locatrix-web', 'browser', 'data');
const json = <T>(path: string) => JSON.parse(readFileSync(join(DATA, path), 'utf8')) as T;
const figures = (): Figure[] =>
  existsSync(join(DATA, 'content', 'RO.json'))
    ? (json<{ views?: { id: string; figures: Figure[] }[] }>('content/RO.json').views?.find(
        (v) => v.id === 'childhood',
      )?.figures ?? [])
    : [];

/** The average of a figure's published values from one year to another, as the page writes it in English. */
function average(level: string, id: string, figure: string, from: number, to: number): string {
  const [ref] = figures().find((f) => f.id === figure)!.refs;
  const dataset = json<PlaceFile>(`places/RO/${level}/${id}.json`).datasets.find(
    (d) => d.id === ref.datasetId,
  )!;
  const { values } = dataset.indicators.find((i) => i.id === ref.indicatorId)!;
  const own = values.filter((_, i) => +dataset.periods[i] >= from && +dataset.periods[i] <= to);
  expect(own).toHaveLength(to - from + 1);
  const mean = own.reduce<number>((sum, v) => sum + v!, 0) / own.length;
  return mean.toLocaleString('en-GB', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}

async function open(page: Page, id: string, query = '', base = ''): Promise<Locator> {
  await page.goto(`${base}places/${id}?tab=environment${query}`);
  const card = page.getByTestId('place-childhood');
  await expect(card).toBeVisible();
  return card;
}

test.beforeEach(() => {
  test.skip(figures().length === 0, 'The country does not fill the view');
});

for (const [level, name] of [
  ['lau', 'Biertan'],
  ['lau', 'Municipiul Bârlad'],
  ['nuts3', 'Constanța'],
] as const) {
  test(`${name}: hot days when born in 1985 and in the last 11 years, frost days up to 2022`, async ({
    page,
  }) => {
    const { id } = published.entity(level, name);
    const answer = (await open(page, id, '&childhood=1985')).getByTestId('place-childhood-answer');
    const of = (figure: string, from: number, to: number) => average(level, id, figure, from, to);
    await expect(answer).toContainText(
      `When you were 5 to 15 (1990–2000): ${of('hot-days', 1990, 2000)} hot days a year`,
    );
    await expect(answer).toContainText(
      `In the last 11 years (2015–2025): ${of('hot-days', 2015, 2025)} hot days a year`,
    );
    await expect(answer).toContainText(
      `Frost days: ${of('frost-days', 1990, 2000)} a year in 1990–2000, ${of('frost-days', 2012, 2022)} a year in 2012–2022.`,
    );
  });
}

test('a mountain commune starts with frost days, before the method changed', async ({ page }) => {
  const { id } = published.entity('lau', 'Dămuc');
  const card = await open(page, id, '&childhood=1985');
  await expect(card.getByTestId('place-childhood-answer')).toContainText(
    `In the 11 years before 2023 (2012–2022): ${average('lau', id, 'frost-days', 2012, 2022)} frost days a year`,
  );
  await expect(card.getByTestId('place-childhood-born').locator('option').last()).toHaveText(
    '1996',
  );
});

test('the Overview links to it; the birth year stays in the address', async ({ page }) => {
  await page.goto(`places/${published.entity('lau', 'Biertan').id}`);
  await page
    .getByTestId('place-view-links')
    .getByRole('link', { name: 'The climate of your childhood' })
    .click();
  const card = page.getByTestId('place-childhood');
  await card.getByLabel('Year of birth').selectOption('1970');
  await expect.poll(() => param(page, 'childhood')).toBe('1970');
  await expect(card).toContainText('When you were 5 to 15 (1975–1985)');
  await page.reload();
  await expect(card).toContainText('When you were 5 to 15 (1975–1985)');
});

test('reads in Romanian on a 360 px phone without scrolling sideways; axe passes', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  const { id } = published.entity('lau', 'Biertan');
  const card = await open(page, id, '&childhood=1999', '/ro/');
  await expect(card).toContainText('Când aveați între 5 și 15 ani (2004–2014)');
  await expect(card).toContainText('zile tropicale pe an');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  const summary = card.locator('summary');
  for (const target of [summary, card.getByTestId('place-childhood-born')]) {
    expect((await target.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  }
  await summary.click();
  await expect(card.locator('tbody tr')).toHaveCount(65);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  await audit(page, card);
});
