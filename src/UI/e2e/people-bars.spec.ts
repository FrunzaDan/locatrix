import type { Locator, Page } from '@playwright/test';
import { audit } from './axe';
import { expect, formatted, mapReady, published, test } from './fixtures';

// "Places and people in each colour": under Explore's map two bars say how many places and how many people each colour
// covers. Expected numbers are added up here from the built files, not taken from the page.

const LEVEL = 'lau';
const PEOPLE = { dataset: 'ro-population-uat', indicator: 'population_domicile' };

/** One indicator's values of a period at the municipalities. */
function valuesAt(dataset: string, indicator: string, period: string): Map<string, number> {
  const ids = new Set(
    published
      .entities()
      .filter((e) => e.level === LEVEL)
      .map((e) => e.id),
  );
  return new Map(
    published
      .rows(dataset)
      .filter((r) => r[0] === indicator && r[2] === period && ids.has(r[1]))
      .map((r) => [r[1], r[3]]),
  );
}

const sum = (values: Iterable<number>) => [...values].reduce((a, b) => a + b, 0);
const percent = (share: number) => `${formatted(share * 100, 1)}%`;
const tidy = (text: string | null) => (text ?? '').replace(/\s+/g, ' ').trim();

const bars = (page: Page) => page.locator('.map-card lx-people-bars');

/** The bars are built, and their population read, only once their room is on screen. */
async function shownBars(page: Page): Promise<Locator> {
  // Again if the bars take the place of their room in the middle of the scroll.
  await expect(async () => {
    await page.locator('.map-card .people').first().scrollIntoViewIfNeeded({ timeout: 5_000 });
    await expect(bars(page).locator('figure')).toBeVisible({ timeout: 5_000 });
  }).toPass();
  return bars(page);
}

/** The widths of a bar's pieces, which must fill it. */
async function filled(part: Locator, bar: 'places' | 'people'): Promise<void> {
  const widths = await part
    .locator(`[data-people-bar="${bar}"] .piece`)
    .evaluateAll((pieces) => pieces.map((p) => parseFloat((p as HTMLElement).style.width)));
  expect(sum(widths)).toBeCloseTo(100, 3);
}

test('says how many places have no pharmacy, and how many people are registered there', async ({
  page,
}) => {
  const dataset = 'ro-health-units-uat';
  const period = published.dataset(dataset).periods.at(-1)!;
  const pharmacies = valuesAt(dataset, 'pharmacies', period);
  const people = valuesAt(PEOPLE.dataset, PEOPLE.indicator, period);
  const none = [...pharmacies].filter(([, v]) => v === 0).map(([id]) => id);
  const there = sum(none.map((id) => people.get(id) ?? 0));

  const asked: string[] = [];
  page.on('request', (r) => {
    const file = new RegExp(`${PEOPLE.dataset}/years/\\d{4}\\.json`).exec(r.url())?.[0];
    if (file) {
      asked.push(file);
    }
  });
  await page.goto(
    `explore?dataset=${dataset}&indicator=pharmacies&level=${LEVEL}&period=${period}`,
  );
  await mapReady(page);
  expect(asked, 'nothing before the bars are on screen').toHaveLength(0);
  const part = await shownBars(page);
  await expect(part.locator('.name').nth(1)).toHaveText(`People registered, ${period}`);
  await expect(part.locator('.summary')).toContainText(
    `In ${percent(none.length / published.count(LEVEL))} of municipalities the value is 0 pharmacies; ` +
      `${percent(there / sum(people.values()))} of the people are registered there.`,
  );
  await filled(part, 'places');
  await filled(part, 'people');

  // The figures, by keyboard.
  const button = part.getByRole('button', { name: 'Show the figures' });
  await button.focus();
  await page.keyboard.press('Enter');
  const table = part.getByRole('table');
  const row = table.getByRole('row').filter({ hasText: /^\s*0 pharmacies/ });
  expect(tidy(await row.textContent())).toContain(formatted(none.length, 0));
  expect(tidy(await row.textContent())).toContain(formatted(there, 0));
  const total = tidy(await table.locator('tfoot tr').textContent());
  expect(total).toContain(formatted(published.count(LEVEL), 0));
  expect(total).toContain(formatted(sum(people.values()), 0));
  await audit(page, part);
  expect(asked, 'one year of people, once').toHaveLength(1);

  // The open figures fit a phone.
  await page.setViewportSize({ width: 360, height: 780 });
  await expect
    .poll(() => part.evaluate((el) => el.scrollWidth - el.clientWidth))
    .toBeLessThanOrEqual(0);
  await page.setViewportSize({ width: 1440, height: 900 });

  // Left out while two maps are compared.
  await page.locator('.map-card').getByRole('button', { name: 'Split map' }).click();
  await expect(bars(page)).toHaveCount(0);
});
