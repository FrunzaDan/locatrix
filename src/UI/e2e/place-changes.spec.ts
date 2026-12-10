import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { audit } from './axe';
import { expect, param, placeTab, published, test } from './fixtures';

// "What changed" on the place Overview (UX wave 6, ADR-0080 idea 2): a timeline of the place's largest moves between
// two consecutive published periods of its key values. Each entry links its value to the category's tab and both
// published values to Explore at their period; the change is computed and says so. Skips itself without place files.

const DATA_DIR = join(__dirname, '..', 'dist', 'locatrix-web', 'browser', 'data');
const county = () => published.entity('nuts3', 'Cluj');

test.beforeEach(() => {
  test.skip(!existsSync(join(DATA_DIR, 'places')), 'No place files are published');
});

test('the timeline links each move to its tab and to Explore at both periods; axe passes', async ({
  page,
}) => {
  const place = county();
  await page.goto(`places/${place.id}`);
  const section = page.getByTestId('place-changes');
  await expect(section).toBeVisible();
  await expect(section.getByRole('heading', { level: 2 })).toHaveText('What changed');
  await expect(section).toContainText('(b − a) / a × 100');

  const entries = section.getByTestId('place-change');
  const count = await entries.count();
  expect(count).toBeGreaterThan(0);
  expect(count).toBeLessThanOrEqual(8);

  // Both published values open Explore with the indicator, the place and each value's own period.
  const first = entries.first();
  const values = first.getByTestId('place-change-explore');
  if ((await values.count()) > 0) {
    await expect(values).toHaveCount(2);
    const [from, to] = await Promise.all([
      values.nth(0).getAttribute('href'),
      values.nth(1).getAttribute('href'),
    ]);
    for (const href of [from, to]) {
      const url = new URL(href!, 'http://x');
      expect(url.pathname).toMatch(/\/explore$/);
      expect(url.searchParams.get('place')).toBe(place.id);
      expect(url.searchParams.get('period')).toBeTruthy();
    }
    expect(new URL(from!, 'http://x').searchParams.get('period')).not.toBe(
      new URL(to!, 'http://x').searchParams.get('period'),
    );
  }

  await audit(page, section);

  // The value's name opens the tab of its category.
  await first.getByTestId('place-change-tab').click();
  await expect.poll(() => param(page, 'tab')).not.toBeNull();
  const tab = param(page, 'tab')!;
  const { link, panel } = placeTab(page, tab);
  await expect(link).toHaveAttribute('aria-current', 'page');
  await expect(panel).toBeVisible();
});
