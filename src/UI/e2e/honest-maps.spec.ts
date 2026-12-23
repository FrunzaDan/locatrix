import type { Page } from '@playwright/test';
import { audit } from './axe';
import { expect, formatted, mapReady, param, published, test } from './fixtures';

// What a map cannot know is said where it matters: a layer that lacks places gives no false "nearest", a town comes
// before the county of its name, ranks and values are not compared across a change of method, a change is written as a
// change, and the drill-down table ranks what the main one does. Expected figures come from the built data.

const PHARMACIES = 'ro-osm-pharmacies-points';
const COUNTS = { dataset: 'ro-health-units-uat', indicators: ['pharmacies', 'pharmacy_points'] };

const answer = (page: Page) => page.locator('lx-analyst-answer');
const tidy = (text: string | null) => (text ?? '').replace(/\s+/g, ' ').trim();

/** Asks the command box, and gives the lines it offered. */
async function ask(page: Page, question: string): Promise<string[]> {
  const input = page.locator('lx-gods-eye-command input');
  // The shortcut works once the page runs: pressed again until the box is there.
  await expect(async () => {
    if (!(await input.isVisible())) {
      await page.keyboard.press('Control+k');
    }
    await expect(input).toBeVisible({ timeout: 1_000 });
  }).toPass();
  await input.fill(question);
  const lines = page.locator('lx-gods-eye-command [role="option"] .text');
  await expect(lines.first()).toBeVisible();
  const offered = (await lines.allTextContents()).map(tidy);
  await input.press('Enter');
  return offered;
}

test('gives no distance to the next pharmacy where one is counted but not mapped', async ({
  page,
}) => {
  const place = published.entity('lau', 'Vetrișoaia');
  const period = published.dataset(COUNTS.dataset).periods.at(-1)!;
  const counted = COUNTS.indicators.map((i) =>
    published.value(COUNTS.dataset, i, place.id, period),
  );
  expect(Math.max(...counted.map((v) => v ?? 0))).toBeGreaterThan(0);
  expect(published.features(PHARMACIES).some((f) => f.properties['uat'] === place.id)).toBe(false);

  await page.goto('gods-eye?layer=none');
  await ask(page, 'nearest pharmacy to Vetrișoaia');
  await expect(answer(page).locator('.sentence')).toContainText(
    'We cannot say which point of Pharmacies (OpenStreetMap) is nearest to Vetrișoaia.',
  );
  await expect(answer(page)).toContainText(`${formatted(counted[0]!, 0)} pharmacy`);
  await expect(answer(page)).not.toContainText(/\d km/);
  await audit(page, answer(page));

  await ask(page, 'count pharmacies in Vetrișoaia');
  await expect(answer(page).locator('.sentence')).toContainText('0 points');
  await expect(answer(page)).toContainText('mapped by volunteers');
});

test('measures from the town before the county of its name, and says which one it is', async ({
  page,
}) => {
  await page.goto('gods-eye?layer=none');
  const offered = await ask(page, 'nearest pharmacies to Sibiu');
  expect(offered[0]).toContain('to Municipiul Sibiu');
  expect(offered[1]).toContain('to Sibiu (county)');
  await expect(answer(page).locator('.sentence')).toContainText(
    /^On the map, the nearest point of .* to Municipiul Sibiu is .* there may be a nearer one the map does not show\.$/,
  );
});

test('in Romanian, names a pharmacy without a name in Romanian', async ({ page }) => {
  await page.goto('../ro/gods-eye?layer=none');
  await ask(page, 'cea mai apropiată farmacie de Petrăchioaia');
  await expect(answer(page).locator('.sentence')).toContainText('Farmacie fără nume');
  await expect(answer(page)).not.toContainText('Unnamed');
});

test('counts no ranks moved across a change of method, and says why', async ({ page }) => {
  await page.goto(
    'explore?dataset=ro-road-accidents-county&indicator=road_accidents_injury&level=nuts3&period=2004',
  );
  await mapReady(page);
  const race = page.getByRole('region', { name: 'Top and bottom' });
  const next = page.getByRole('button', { name: 'Next period' }).first();
  await next.click();
  await expect(race).toContainText(
    'ranks moved since 2004 are not shown: the method changed in 2005',
  );
  await expect(race.locator('.move')).toHaveCount(0);
  await audit(page, race);
  await next.click();
  await expect(race).toContainText('arrows show ranks moved since 2005');
  await expect(race.locator('.move').first()).toBeVisible();
});

test('says at the swipe bar that two periods have different methods, and compares from the new one', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await page.goto(
    'explore?dataset=ro-climate-uat&indicator=frost_days&level=nuts3&period=2025&swipe=2015',
  );
  await mapReady(page);
  const bar = page.locator('lx-explore-swipe-bar');
  await expect(bar).toContainText(
    'The method changed in 2023, so the values of 2015 and 2025 cannot be compared',
  );
  await audit(page, bar);
  const button = bar.getByRole('button', { name: 'Compare from 2023' });
  expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await button.click();
  await expect.poll(() => param(page, 'swipe')).toBe('2023');
  await expect(bar).not.toContainText('The method changed');
});

test('writes changes with their sign under the map, and counts the places in the coverage gap', async ({
  page,
}) => {
  const bars = page.locator('.map-card lx-people-bars');
  const shown = async () => {
    await expect(async () => {
      await page.locator('.map-card .people').first().scrollIntoViewIfNeeded({ timeout: 5_000 });
      await expect(bars.locator('figure')).toBeVisible({ timeout: 5_000 });
    }).toPass();
    return tidy(await bars.locator('.summary').textContent());
  };
  await page.goto(
    'explore?dataset=ro-climate-uat&indicator=frost_days&level=nuts3&period=2025&values=diff&from=2023',
  );
  await mapReady(page);
  expect(await shown()).toMatch(
    /^In .* of counties the change from 2023 to 2025 is between [+−][\d.]+ and [+−][\d.]+ days;/,
  );

  await page.goto(
    'explore?dataset=ro-osm-pharmacies-per-10k&indicator=pharmacies_per_10000&level=lau',
  );
  await mapReady(page);
  const mapped = new Set(published.features(PHARMACIES).map((f) => String(f.properties['uat'])));
  const share = 1 - mapped.size / published.count('lau');
  expect(await shown()).toContain(
    `None mapped in OpenStreetMap: ${formatted(share * 100, 1)}% of municipalities`,
  );
});

test('the drill-down table gives no rank to a change that starts at a small group', async ({
  page,
}) => {
  const arefu = published.entity('lau', 'Arefu');
  await page.goto(
    `explore?dataset=ro-mf-statements-ratios&indicator=mf_loss_making_share&level=nuts3&period=2025&values=diff&from=2008&place=${arefu.parentId}&tab=uat`,
  );
  await mapReady(page);
  const table = page.locator('lx-geo-value-table').last();
  await table.getByPlaceholder('Filter by name').fill('Arefu');
  const row = table.locator('tbody tr', { hasText: 'Arefu' }).first();
  await expect(row).toContainText('pp');
  await expect(row.locator('td').first()).toHaveText(/^\s*(–|—)?\s*$/);
});

test.describe('on a touch screen', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 360, height: 780 } });

  test('Find’s buttons are 44 px high', async ({ page }) => {
    await page.goto(
      `../ro/find?level=lau&near=${published.entity('lau', 'Municipiul Sibiu').id}:25&c=${COUNTS.dataset}.${COUNTS.indicators[0]}:gt:0`,
    );
    await expect(page.locator('.results .count')).toBeVisible();
    const buttons = [
      page.locator('lx-save-view button'),
      page.locator('lx-find-near .remove'),
      page.locator('lx-find-condition .remove'),
      page.locator('.actions button').first(),
      page.locator('lx-find-map button').first(),
      page.locator('lx-find-results .toolbar button').first(),
    ];
    for (const button of buttons) {
      const box = (await button.boundingBox())!;
      expect(Math.min(box.height, box.width)).toBeGreaterThanOrEqual(44);
    }
  });
});

for (const [path, question, layer, gap] of [
  ['', 'nearest school to Biertan', 'ro-edu-schools', 'Positions are approximate'],
  ['', 'nearest kindergarten to Biertan', 'ro-edu-kindergartens', 'Positions are approximate'],
  [
    '../ro/',
    'cea mai apropiată școală de Biertan',
    'ro-edu-schools',
    'Pozițiile sunt aproximative',
  ],
] as const) {
  test(`${question}: the ministry's own, in its place, with what its position is worth`, async ({
    page,
  }) => {
    const place = published.entity('lau', 'Biertan');
    const names = published
      .features(layer)
      .filter((f) => f.properties['uat'] === place.id)
      .map((f) => String(f.properties['name']));
    await page.goto(`${path}gods-eye?layer=none`);
    await ask(page, question);
    await expect(answer(page).locator('.sentence')).toContainText(
      new RegExp(names.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')),
    );
    await expect(answer(page)).toContainText(gap);
  });
}

test("a school's card says which classes it has and that its position is approximate", async ({
  page,
}) => {
  const layer = 'ro-edu-schools-high';
  const school = published
    .features(layer)
    .find((f) => f.properties['others'] && f.properties['classes'])!;
  const [lng, lat] = school.geometry.coordinates as [number, number];
  await page.goto(
    `gods-eye?layer=none&overlays=${layer}&view=${lng},${lat},14&feature=${layer}/${school.id}`,
  );
  await mapReady(page);
  const card = page.locator('lx-overlay-feature-card');
  await expect(card).toContainText(String(school.properties['name']));
  await expect(card).toContainText(String(school.properties['classes']));
  await expect(card).toContainText(String(school.properties['others']));
  await expect(card).toContainText('Approximate position');
  await audit(page, card);
});
