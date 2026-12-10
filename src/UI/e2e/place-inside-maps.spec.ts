import { audit } from './axe';
import { expect, openPlaceTab, published, test } from './fixtures';

// The Around tab's small maps of the places inside a place (UX wave 4, ADR-0079): a county's municipalities, whose
// boundaries are a heavy (tiled) file, load only after "Show maps". Not run in the wave that wrote it.

test('a county’s Around tab draws small maps of its municipalities after Show maps', async ({
  page,
}) => {
  test.setTimeout(180_000);
  const county = published.entity('nuts3', 'Cluj');
  await page.goto(`places/${county.id}`);
  await openPlaceTab(page, 'around');

  const section = page.locator('lx-place-inside-maps');
  await expect(section.locator('h2')).toContainText(county.name);
  const show = section.getByRole('button', { name: /Show maps/ });
  // The municipal boundary file is large: nothing is drawn, and nothing fetched, until the button is pressed.
  await expect(show).toBeVisible();
  await expect(section.locator('lx-place-inside-map')).toHaveCount(0);
  await show.click();

  const maps = section.locator('lx-place-inside-map');
  await expect(maps.first()).toBeVisible();
  expect(await maps.count()).toBeLessThanOrEqual(6);
  const first = maps.first();
  // Each map: a title to Explore with the county picked, the period, a legend, the sources, and places that link.
  await expect(first.locator('h3 a')).toHaveAttribute('href', /\/explore\?.*place=/);
  await expect(first.locator('lx-inside-map-legend')).toBeVisible();
  await expect(first.locator('lx-source-chip')).toBeVisible();
  await expect(first.locator('path.place').first()).toBeVisible();
  const places = first.locator('ul.list a');
  await expect(places.first()).toHaveAttribute('href', /\/places\//);
  await expect(first.locator('ul.list a[tabindex="0"]')).toHaveCount(1);
  await audit(page, section);

  // A click on a municipality opens its page.
  await first.locator('path.place').first().click();
  await expect(page).toHaveURL(/\/places\//);
});
