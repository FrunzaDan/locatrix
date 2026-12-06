import type { Page } from '@playwright/test';
import { expect, formatted, mapReady, param, published, test } from './fixtures';

// Former ids (ADR-0063): a link shared before the contract-v4 renames (`overlays=earthquakes`) still opens the layer,
// and the address is rewritten in place to the current ids (no history entry). The former ids come from the
// published catalog's `formerIds`; no dataset was renamed, so the dataset case lends one a former id in the catalog.

const card = (page: Page) => page.getByRole('complementary', { name: 'Map feature details' });
const toggle = (page: Page, title: string) =>
  page.locator('.layers mat-slide-toggle').filter({ hasText: title }).getByRole('switch');

/** The overlay that lists `former` among its former ids (from the published catalog). */
function renamedFrom(former: string) {
  const overlay = (published.catalog().overlays ?? []).find((o) =>
    (o.formerIds ?? []).includes(former),
  );
  if (!overlay) {
    throw new Error(`No published overlay was renamed from ${former}.`);
  }
  return published.overlay(overlay.id);
}

test("God's Eye opens a link with a former overlay id at the current id and rewrites the address", async ({
  page,
}) => {
  const overlay = renamedFrom('earthquakes');
  expect(overlay.id).toBe('ro-earthquakes');
  const strongest = published
    .features(overlay.id)
    .reduce((top, f) =>
      Number(f.properties['magnitude']) > Number(top.properties['magnitude']) ? f : top,
    );

  const year = String(strongest.properties['time']).slice(0, 4);

  await page.goto(
    `gods-eye?layer=none&overlays=earthquakes&feature=earthquakes/${strongest.id}&otime=earthquakes:${year}`,
  );
  await mapReady(page);
  const length = await page.evaluate(() => history.length);

  expect(param(page, 'overlays')).toBe(overlay.id);
  expect(param(page, 'feature')).toBe(`${overlay.id}/${strongest.id}`);
  expect(param(page, 'otime')).toBe(`${overlay.id}:${year}`);
  await expect(toggle(page, overlay.title)).toHaveAttribute('aria-checked', 'true');
  await expect(card(page).getByRole('heading', { level: 2 })).toHaveText(
    String(strongest.properties['name']),
  );
  await expect(card(page)).toContainText(formatted(Number(strongest.properties['magnitude']), 1));
  // Replaced, not pushed: the page with the former ids is not one step back.
  expect(length).toBe(await freshHistoryLength(page, `gods-eye?layer=none&overlays=${overlay.id}`));
});

test("God's Eye keeps a link with current ids as it is", async ({ page }) => {
  const overlay = renamedFrom('osm-schools');

  await page.goto(`gods-eye?layer=none&overlays=${overlay.id},ro-rivers`);
  await mapReady(page);

  expect(param(page, 'overlays')).toBe(`${overlay.id},ro-rivers`);
  await expect(toggle(page, overlay.title)).toHaveAttribute('aria-checked', 'true');
});

test('the embedded map opens a former dataset id at the current one and rewrites the address', async ({
  page,
}) => {
  // A catalog in which ro-school-network was once published as "school-network" (no dataset was renamed yet).
  await page.route('**/data/catalog.json', async (route) => {
    const response = await route.fetch();
    const catalog = (await response.json()) as { datasets: { id: string; formerIds?: string[] }[] };
    catalog.datasets.find((d) => d.id === 'ro-school-network')!.formerIds = ['school-network'];
    await route.fulfill({ response, json: catalog });
  });
  const dataset = published.catalog().datasets.find((d) => d.id === 'ro-school-network')!;

  await page.goto('embed/map?dataset=school-network&indicator=education_units&level=nuts3');
  await mapReady(page);

  expect(param(page, 'dataset')).toBe('ro-school-network');
  expect(param(page, 'indicator')).toBe('education_units');
  await expect(page.locator('lx-map-legend')).toContainText(
    dataset.indicators.find((i) => i.id === 'education_units')!.name,
  );
  await expect(page.locator('.notice')).toHaveCount(0);
});

/** The history length of a fresh tab opened at `url` (the length an address with no extra entry has). */
async function freshHistoryLength(page: Page, url: string): Promise<number> {
  const other = await page.context().newPage();
  await other.goto(url);
  await mapReady(other);
  const length = await other.evaluate(() => history.length);
  await other.close();
  return length;
}
