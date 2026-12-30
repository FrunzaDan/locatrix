import type { Page } from '@playwright/test';
import { expect, formatted, mapReady, param, published, test } from './fixtures';

// Former ids (ADR-0063): a link shared before the contract-v4 renames (`overlays=earthquakes`) still opens the layer,
// and the address is rewritten in place to the current ids (no history entry). The former ids come from the
// published catalog's `formerIds`.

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

/** The history length of a fresh tab opened at `url` (the length an address with no extra entry has). */
async function freshHistoryLength(page: Page, url: string): Promise<number> {
  const other = await page.context().newPage();
  await other.goto(url);
  await mapReady(other);
  const length = await other.evaluate(() => history.length);
  await other.close();
  return length;
}
