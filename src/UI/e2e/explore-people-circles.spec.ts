import { audit } from './axe';
import { expect, mapReady, param, published, test } from './fixtures';

// "Areas | People" over Explore's map (ADR-0134): places as circles sized by their people, with a size legend. The
// population is read only once it is asked for.

const DATASET = 'ro-health-units-uat';
const PLACE = published.entity('nuts3', 'Cluj');
const URL = `explore?dataset=${DATASET}&indicator=pharmacies`;

test('draws circles once asked, reading the population only then, and keeps them in the link', async ({
  page,
}) => {
  const asked: string[] = [];
  page.on('request', (r) => {
    if (/centres\.json/.test(r.url())) {
      asked.push(r.url());
    }
  });
  await page.goto(`${URL}&level=lau`);
  await mapReady(page);
  const bar = page.locator('lx-explore-draw-bar');
  await expect(bar.getByRole('radio', { name: 'Areas' })).toBeChecked();
  expect(asked).toHaveLength(0);

  await bar.getByRole('radio', { name: 'People' }).click();
  await expect(bar).toContainText('Circle area:');
  await expect(bar.getByRole('listitem').first()).toBeVisible();
  await expect.poll(() => param(page, 'draw')).toBe('people');
  expect(asked).toHaveLength(1);
  await audit(page, bar);

  // Two maps side by side draw areas, and say why.
  await page.locator('.map-card').getByRole('button', { name: 'Split map' }).click();
  await expect(bar.getByRole('radio', { name: 'People' })).toBeDisabled();
  await expect(bar).toContainText('Close the split map');
});

test('says a place’s people on its card, and fits a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 780 });
  await page.goto(`${URL}&level=nuts3&draw=people&place=${PLACE.id}`);
  await mapReady(page);
  const bar = page.locator('lx-explore-draw-bar');
  await expect(bar).toContainText('Circle area:');
  expect(await bar.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);

  // The next place by rank, from the keyboard: said with its value and its people.
  await page.locator('.map-card canvas.maplibregl-canvas').first().focus();
  await page.keyboard.press('n');
  await expect(page.locator('lx-choropleth-map [aria-live="polite"]').first()).toContainText(
    /(People registered|Residents), \d{4}: \d/,
  );
});
