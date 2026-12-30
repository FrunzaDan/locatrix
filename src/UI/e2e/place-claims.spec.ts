import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { audit } from './axe';
import { expect, param, published, test } from './fixtures';

// "Check a claim" (`/claims`, view `claims`, ADR-0104): the figures shown are those of the place's published file, a link
// opens the same place and claim, and a rank asks for one year only. Skips itself where the country has no such view.

interface PlaceFile {
  datasets: {
    id: string;
    periods: string[];
    indicators: { id: string; values: (number | null)[] }[];
  }[];
}

const DATA = join(__dirname, '..', 'dist', 'locatrix-web', 'browser', 'data');
const json = <T>(path: string) => JSON.parse(readFileSync(join(DATA, path), 'utf8')) as T;
const filled = () =>
  existsSync(join(DATA, 'content', 'RO.json')) &&
  !!json<{ views?: { id: string }[] }>('content/RO.json').views?.some((v) => v.id === 'claims');
const place = (name: string) => published.entity('lau', name).id;

/** The first and last number of people registered in a locality, as English writes them. */
function people(id: string) {
  const file = json<PlaceFile>(`places/RO/lau/${id}.json`);
  const own = file.datasets.find((d) => d.id === 'ro-population-uat')!;
  const { values } = own.indicators.find((i) => i.id === 'population_domicile')!;
  const text = (i: number) => (values.at(i) ?? 0).toLocaleString('en-GB');
  return { from: own.periods[0], before: text(0), to: own.periods.at(-1), now: text(-1) };
}
const answer = (page: Page) => page.locator('lx-claim-answer');

test.beforeEach(() => {
  test.skip(!filled(), 'The country does not fill the view');
});

test('from the Overview to an answer whose figures are the published ones', async ({ page }) => {
  const id = place('Biertan');
  await page.goto(`places/${id}`);
  await page.getByTestId('place-view-links').getByRole('link', { name: 'Check a claim' }).click();
  await expect(page).toHaveURL(new RegExp(`/claims\\?place=${id}$`));
  await page.getByRole('button', { name: 'The population has halved' }).click();
  await expect.poll(() => param(page, 'claim')).toBe('halved');
  const { from, before, to, now } = people(id);
  await expect(answer(page).getByTestId('claim-lead')).toHaveText('Not by this figure');
  await expect(answer(page).getByTestId('claim-figures')).toContainText(
    `In ${from}, ${before} people were registered here. In ${to}, ${now} people.`,
  );
});

test('reads in Romanian on a 360 px phone without scrolling sideways; axe passes', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto(`/ro/claims?place=${place('Biertan')}&claim=older`);
  await expect(answer(page).getByTestId('claim-lead')).toHaveText('Cifrele nu spun același lucru');
  await expect(answer(page).getByTestId('claim-figures')).toContainText(
    /Cu domiciliul aici, \d{4}: \d+ de persoane de 65 de ani și peste/,
  );
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  for (const target of await page.locator('[data-claim] button, [data-claim] tbody a').all()) {
    expect((await target.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  }
  await audit(page, page.locator('lx-claims-page'));
});
