import type { Download, Page } from '@playwright/test';
import { audit } from './axe';
import { expect, formatted, mapReady, param, published, test } from './fixtures';

// No change over time across a break in the series (ADR-0106): the method of the frost days changed in 2023, so a map
// of the change from 2022 to 2025 shows the published values, says why, and offers 2023. Expected values are worked out
// here from the built data.

interface Case {
  readonly dataset: string;
  readonly indicator: string;
  /** The period of the new method's first value, one before it, and one after it. */
  readonly start: string;
  readonly before: string;
  readonly latest: string;
}
const FROST: Case = {
  dataset: 'ro-climate-uat',
  indicator: 'frost_days',
  start: '2023',
  before: '2022',
  latest: '2025',
};
const LEVEL = 'nuts3';

const value = ({ dataset, indicator }: Case, place: string, period: string) =>
  published.value(dataset, indicator, published.entity(LEVEL, place).id, period);
const decimals = ({ dataset, indicator }: Case) =>
  published.dataset(dataset).indicators.find((i) => i.id === indicator)!.decimals;

const address = (c: Case, values: string, from: string, page = 'explore') =>
  `${page}?dataset=${c.dataset}&indicator=${c.indicator}&level=${LEVEL}&period=${c.latest}&values=${values}&from=${from}`;

async function text(download: Download): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of await download.createReadStream()) {
    chunks.push(chunk as Buffer);
  }
  return Buffer.concat(chunks).toString('utf8');
}
const table = (page: Page) => page.locator('lx-geo-value-table');
const row = async (page: Page, name: string) => {
  await table(page).getByPlaceholder('Filter by name').fill(name);
  return table(page).locator('tr', { hasText: name }).first();
};

test('Explore gives no change across the break, nor does its CSV, says why, and compares from the new method', async ({
  page,
}) => {
  const c = FROST;
  const [before, start, latest] = [c.before, c.start, c.latest].map((p) => value(c, 'Cluj', p));
  await page.goto(address(c, 'diff', c.before));
  await mapReady(page);
  const control = page.locator('lx-value-view-control');
  await expect(control).toContainText(`No change from ${c.before} to ${c.latest} is given`);
  await expect(control).toContainText(`the method changed in ${c.start}`);
  // The published value, never the change across the break.
  const own = await row(page, 'Cluj');
  await expect(own).toContainText(formatted(latest, decimals(c)));
  await expect(own).not.toContainText(formatted(Math.abs(latest - before), 1));
  await expect(page.locator('lx-map-legend')).not.toContainText('computed');
  await audit(page);
  const download = page.waitForEvent('download');
  await table(page).getByRole('button', { name: 'CSV' }).click();
  const csv = await text(await download);
  expect(csv).not.toContain('(computed)');
  expect(csv).toContain(`the method changed in ${c.start}`);

  await control.getByRole('button', { name: `Compare from ${c.start}` }).click();
  await expect.poll(() => param(page, 'from')).toBe(c.start);
  await expect(control).not.toContainText('the method changed');
  await expect(page.locator('lx-map-legend')).toContainText(`${c.start}–${c.latest} (computed)`);
  await expect(await row(page, 'Cluj')).toContainText(formatted(Math.abs(latest - start), 1));
});

test('the embedded map and God’s Eye follow the same rule', async ({ page }) => {
  await page.goto(address(FROST, 'diff', FROST.before, 'embed/map'));
  await expect(page.locator('.notice')).toContainText(`the method changed in ${FROST.start}`);
  await page.goto(address(FROST, 'diff', FROST.start, 'embed/map'));
  await expect(page.locator('lx-map-legend')).toContainText('(computed)');
  await expect(page.locator('.notice')).toHaveCount(0);

  await page.goto(
    `gods-eye?layer=${FROST.dataset}/${FROST.indicator}&level=${LEVEL}&values=diff&from=${FROST.before}`,
  );
  await expect(page.locator('lx-value-view-control')).toContainText(
    `the method changed in ${FROST.start}`,
  );
});

test('on a narrow phone, in Romanian, the reason and the button fit', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto(`../ro/${address(FROST, 'diff', FROST.before)}`);
  const control = page.locator('lx-value-view-control');
  await expect(control).toContainText(`metoda s-a schimbat în ${FROST.start}`);
  const button = control.getByRole('button', { name: `Comparați din ${FROST.start}` });
  expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    ),
  ).toBe(0);
  await button.click();
  await expect(control).not.toContainText('metoda s-a schimbat');
});
