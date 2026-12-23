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

test('a rank reads one year, only when it is opened, and names no worst place', async ({
  page,
}) => {
  const asked: string[] = [];
  page.on('request', (r) => r.url().includes('/data/datasets/') && asked.push(r.url()));
  await page.goto(`claims?place=${place('Municipiul Sibiu')}`);
  await expect(page.locator('[data-claim]').first()).toBeVisible();
  expect(asked).toEqual([]);
  await page.locator('#claim-school-worst').click();
  await expect(answer(page).getByTestId('claim-figures')).toContainText(
    /Place \d+ of \d+ among the municipalities of the county/,
  );
  await expect(answer(page).getByTestId('claim-figures')).not.toContainText('The lowest value');
  expect(asked.length).toBeGreaterThan(0);
  expect(asked.length).toBeLessThanOrEqual(2);
});

test('a link opens the same claim in view; the figures are copied with source and link', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const id = place('Biertan');
  await page.goto(`claims?place=${id}&claim=poorest#claim-poorest`);
  await expect(page.locator('#claim-poorest')).toBeInViewport();
  await expect(answer(page).getByTestId('claim-lead')).toHaveText(
    'No published figure answers this',
  );
  await answer(page).getByTestId('claim-copy').click();
  await expect(answer(page).getByRole('status')).toHaveText('Copied.');
  const line = await page.evaluate(() => navigator.clipboard.readText());
  // The reason comes before the nearest figure, so the line cannot pass for an answer to the claim.
  expect(line).toMatch(
    /^Biertan, Sibiu\. We have no .* Own revenue per inhabitant, \d{4}: .*, through Clar\. /,
  );
  expect(line).toContain(`/en/claims?place=${id}&claim=poorest#claim-poorest`);
});

test('the search finds the page, which asks for a place', async ({ page }) => {
  await page.goto('about');
  await page.getByRole('button', { name: 'Search places, data and pages' }).click();
  await page.getByRole('combobox').fill('check a claim');
  await page.getByRole('option', { name: /^Check a claim/ }).click();
  await expect(page).toHaveURL(/\/en\/claims$/);
  await page.getByTestId('place-picker').fill('Biertan');
  await page
    .locator('lx-place-picker')
    .getByRole('button', { name: /Biertan/ })
    .click();
  await expect.poll(() => param(page, 'place')).toBe(place('Biertan'));
  await expect(page.locator('[data-claim]').first()).toBeVisible();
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

test('the sidebar opens the page, which asks for a place first', async ({ page }) => {
  await page.goto('dashboard');
  const link = page.locator('lx-sidebar nav a[href$="/claims"]');
  await link.click();
  await expect(page).toHaveURL(/\/claims$/);
  await expect(link).toHaveAttribute('aria-current', 'page');
  await expect(page.getByRole('heading', { level: 1, name: 'Check a claim' })).toBeVisible();
  await expect(page.getByLabel('Which place is it about?')).toBeVisible();
});
