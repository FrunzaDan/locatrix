import type { Page } from '@playwright/test';
import { audit } from './axe';
import { expect, formatted, mapReady, published, test } from './fixtures';

// What a map cannot know is said where it matters: a layer that lacks places gives no false "nearest", and a position
// that is approximate is called so. Expected figures come from the built data.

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

test('in Romanian, names a pharmacy without a name in Romanian', async ({ page }) => {
  await page.goto('../ro/gods-eye?layer=none');
  await ask(page, 'cea mai apropiată farmacie de Petrăchioaia');
  await expect(answer(page).locator('.sentence')).toContainText('Farmacie fără nume');
  await expect(answer(page)).not.toContainText('Unnamed');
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
