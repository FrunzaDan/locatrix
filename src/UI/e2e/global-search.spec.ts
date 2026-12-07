import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { audit } from './axe';
import { expect, published, test } from './fixtures';

// The search in the top bar (roadmap D1): places at every level, datasets and indicators. Names come from the
// published data, never typed in.

const box = (page: Page) =>
  page.getByRole('combobox', { name: 'Search places, datasets and indicators' });

/** A county whose name no other place has, so it is the one exact match and comes first. */
function uniqueCounty() {
  const entities = published.entities();
  const county = entities.find(
    (e) =>
      e.level === 'nuts3' &&
      entities.filter((o) => o.name.toLowerCase() === e.name.toLowerCase()).length === 1,
  );
  if (!county) {
    throw new Error('The published geography has no county with a unique name');
  }
  return county;
}

test(
  'finds a county by name and opens its place page with the keyboard',
  { tag: '@smoke' },
  async ({ page }) => {
    const county = uniqueCounty();
    await page.goto('datasets');
    await box(page).fill(county.name);
    const places = page.getByRole('group', { name: 'Places' });
    const first = places.getByRole('option').first();
    await expect(first).toHaveAccessibleName(new RegExp(`^${escape(county.name)},`));
    // The first result is active (aria-activedescendant), so Enter chooses it.
    await expect(box(page)).toHaveAttribute(
      'aria-activedescendant',
      (await first.getAttribute('id'))!,
    );
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(new RegExp(`/en/places/${county.id}$`));
    await expect(box(page)).toHaveValue('');
  },
);

test('opens a dataset page and an indicator in Explore', async ({ page }) => {
  // A dataset whose title is its own, and an indicator whose name no other indicator has (results are capped).
  const datasets = published.catalog().datasets.filter((d) => d.status !== 'failed');
  const indicatorNames = datasets.flatMap((d) => d.indicators.map((i) => i.name));
  const dataset = datasets.find(
    (d) =>
      datasets.filter((o) => o.title === d.title).length === 1 &&
      d.indicators.some((i) => indicatorNames.filter((n) => n === i.name).length === 1),
  )!;
  const indicator = dataset.indicators.find(
    (i) => indicatorNames.filter((n) => n === i.name).length === 1,
  )!;
  await page.goto('dashboard');
  await box(page).fill(dataset.title);
  await page
    .getByRole('group', { name: 'Datasets' })
    .getByRole('option', { name: new RegExp(`^${escape(dataset.title)},`) })
    .first()
    .click();
  await expect(page).toHaveURL(new RegExp(`/en/datasets/${dataset.id}$`));
  await expect(page.getByRole('heading', { name: dataset.title })).toBeVisible();

  await box(page).fill(indicator.name);
  await page
    .getByRole('group', { name: 'Indicators' })
    .getByRole('option', {
      name: new RegExp(`^${escape(indicator.name)}, ${escape(dataset.title)}$`),
    })
    .click();
  await expect(page).toHaveURL(/\/en\/explore\?/);
  const url = new URL(page.url());
  expect(url.searchParams.get('dataset')).toBe(dataset.id);
  expect(url.searchParams.get('indicator')).toBe(indicator.id);
});

test('/ focuses the search, except while typing in another field', async ({ page }) => {
  await page.goto('datasets');
  await expect(page.getByRole('heading', { level: 1, name: 'Datasets' })).toBeVisible();
  // The search loads once the page is idle (@defer in the shell).
  await expect(box(page)).toBeVisible();
  await page.keyboard.press('/');
  await expect(box(page)).toBeFocused();
  await expect(box(page)).toHaveValue('');

  const filter = page.getByLabel('Search datasets, indicators, tags');
  await filter.fill('a');
  await filter.press('/');
  await expect(filter).toBeFocused();
  await expect(filter).toHaveValue('a/');
});

test('/ pressed before the deferred search has loaded still focuses it', async ({ page }) => {
  // The search's chunk is held until the key is pressed, so the box is certainly not loaded yet. (Waiting for the
  // placeholder instead raced the shell's `@defer (on idle)`: under load the box could load first and the wait hung
  // for 60 s, wave 21.)
  const chunk = searchChunk();
  let release: () => void = () => undefined;
  const pressed = new Promise<void>((resolve) => (release = resolve));
  await page.route(`**/${chunk}`, async (route) => {
    await pressed;
    await route.continue();
  });
  await page.goto('datasets');
  await expect(page.getByRole('heading', { level: 1, name: 'Datasets' })).toBeVisible();
  await expect(page.locator('.search-slot')).toBeAttached();
  await expect(page.locator('#lx-global-search-input')).toHaveCount(0);
  await page.keyboard.press('/');
  release();
  await expect(box(page)).toBeFocused();
  await expect(box(page)).toHaveValue('');
});

test('Escape closes the list, then clears the text', async ({ page }) => {
  const county = uniqueCounty();
  await page.goto('datasets');
  await box(page).fill(county.name);
  await expect(page.getByRole('listbox')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('listbox')).toHaveCount(0);
  await expect(box(page)).toHaveValue(county.name);
  await page.keyboard.press('Escape');
  await expect(box(page)).toHaveValue('');
});

test('on a small screen the search button opens the field', async ({ page }) => {
  await page.setViewportSize({ width: 400, height: 800 });
  await page.goto('datasets');
  const open = page.getByRole('button', { name: 'Search', exact: true });
  await expect(box(page)).toBeHidden();
  await open.click();
  await expect(box(page)).toBeFocused();
  await expect(open).toHaveAttribute('aria-expanded', 'true');
  await page.keyboard.press('Escape');
  await expect(box(page)).toBeHidden();
  await expect(open).toBeFocused();
});

test('passes axe with the results open', async ({ page }) => {
  const county = uniqueCounty();
  await page.goto('datasets');
  await box(page).fill(county.name.slice(0, 2));
  await expect(page.getByRole('listbox')).toBeVisible();
  await expect(page.locator('.status[aria-live="polite"]')).toHaveText(/\d+ results?/);
  await audit(page);
});

/** The built chunk that defines the deferred search component (`lx-global-search`), from the English build. */
function searchChunk(): string {
  const dir = join(__dirname, '..', 'dist', 'locatrix-web', 'browser', 'en');
  const found = readdirSync(dir).filter(
    (f) =>
      f.startsWith('chunk-') &&
      f.endsWith('.js') &&
      readFileSync(join(dir, f), 'utf8').includes('selectors:[[`lx-global-search`]]'),
  );
  if (found.length !== 1) {
    throw new Error(`Expected one chunk defining lx-global-search, found ${found.length}`);
  }
  return found[0];
}

/** A text as a literal inside a regular expression. */
function escape(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
