import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { audit } from './axe';
import { expect, published, test } from './fixtures';

// The search (roadmap D1), a command palette since UX wave 3 (ADR-0079): a button in the top bar opens a dialog that
// finds places, indicators, datasets, categories, pages and the current page's tabs, with a preview of the active
// result. Names come from the published data, never typed in.

const NAME = 'Search places, data and pages';
const trigger = (page: Page) => page.getByRole('button', { name: NAME });
const dialog = (page: Page) => page.getByRole('dialog', { name: NAME });
const box = (page: Page) => page.getByRole('combobox', { name: NAME });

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

/** Opens the palette with its button and waits for the field to take the focus. */
async function open(page: Page): Promise<void> {
  await trigger(page).click();
  await expect(box(page)).toBeFocused();
}

test(
  'finds a county by name and opens its place page with the keyboard',
  { tag: '@smoke' },
  async ({ page }) => {
    const county = uniqueCounty();
    await page.goto('datasets');
    await open(page);
    await box(page).fill(county.name);
    const places = page.getByRole('group', { name: 'Places' });
    const first = places.getByRole('option').first();
    await expect(first).toHaveAccessibleName(new RegExp(`^${escape(county.name)} `));
    // The best group comes first and its first result is active (aria-activedescendant), so Enter chooses it.
    await expect(box(page)).toHaveAttribute(
      'aria-activedescendant',
      (await first.getAttribute('id'))!,
    );
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(new RegExp(`/en/places/${county.id}$`));
    await expect(dialog(page)).toHaveCount(0);
  },
);

test('opens a dataset page, and an indicator at its dataset or in Explore', async ({ page }) => {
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
  await open(page);
  await box(page).fill(dataset.title);
  await page
    .getByRole('group', { name: 'Datasets' })
    .getByRole('option', { name: new RegExp(`^${escape(dataset.title)} `) })
    .first()
    .click();
  await expect(page).toHaveURL(new RegExp(`/en/datasets/${dataset.id}$`));
  await expect(page.getByRole('heading', { name: dataset.title, level: 1 })).toBeVisible();

  const option = () =>
    page.getByRole('group', { name: 'Indicators' }).getByRole('option', {
      name: new RegExp(`^${escape(indicator.name)} ${escape(dataset.title)}$`),
    });
  await open(page);
  await box(page).fill(indicator.name);
  await option().click();
  await expect(page).toHaveURL(
    new RegExp(`/en/datasets/${dataset.id}\\?tab=indicators#indicator-${escape(indicator.id)}$`),
  );

  // Shift+Enter: the indicator in Explore.
  await open(page);
  await box(page).fill(indicator.name);
  await option().hover();
  await page.keyboard.press('Shift+Enter');
  await expect(page).toHaveURL(/\/en\/explore\?/);
  const url = new URL(page.url());
  expect(url.searchParams.get('dataset')).toBe(dataset.id);
  expect(url.searchParams.get('indicator')).toBe(indicator.id);
});

test('finds pages and categories, and previews a dataset with its sources', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const catalog = published.catalog();
  const dataset = catalog.datasets.find(
    (d) => d.status !== 'failed' && d.description && d.sourceIds.length > 0,
  )!;
  await page.goto('dashboard');
  await open(page);
  await box(page).fill('Explore');
  await expect(
    page.getByRole('group', { name: 'Pages' }).getByRole('option', { name: 'Explore' }),
  ).toBeVisible();

  await box(page).fill(dataset.title);
  await page
    .getByRole('group', { name: 'Datasets' })
    .getByRole('option', { name: new RegExp(`^${escape(dataset.title)} `) })
    .first()
    .hover();
  const preview = dialog(page).getByRole('region', { name: dataset.title });
  await expect(preview).toBeVisible();
  // One or two sources by name, more behind their count (ADR-0124).
  await expect(preview.getByText(/^(Source:|Sources \(\d+\))$/)).toBeVisible();
});

test('/ and Ctrl+K open the palette, except / while typing in another field', async ({ page }) => {
  await page.goto('datasets');
  await expect(page.getByRole('heading', { level: 1, name: 'Datasets' })).toBeVisible();
  // The search loads once the page is idle (@defer in the shell).
  await expect(trigger(page)).toBeVisible();
  await page.keyboard.press('/');
  await expect(box(page)).toBeFocused();
  await expect(box(page)).toHaveValue('');
  await page.keyboard.press('Escape');
  await expect(dialog(page)).toHaveCount(0);

  const filter = page.getByLabel('Search datasets, indicators, tags');
  await filter.fill('a');
  await filter.press('/');
  await expect(filter).toBeFocused();
  await expect(filter).toHaveValue('a/');

  await filter.press('ControlOrMeta+k');
  await expect(box(page)).toBeFocused();
  // Escape closes it and gives the focus back.
  await page.keyboard.press('Escape');
  await expect(filter).toBeFocused();
});

test('/ pressed before the deferred search has loaded still opens it', async ({ page }) => {
  // The search's chunk is held until the key is pressed, so the button is certainly not loaded yet. (Waiting for the
  // placeholder instead raced the shell's `@defer (on idle)`: under load the button could load first, wave 21.)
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
  await expect(page.locator('#lx-search-trigger')).toHaveCount(0);
  await page.keyboard.press('/');
  release();
  await expect(box(page)).toBeFocused();
  await expect(box(page)).toHaveValue('');
});

test('on a small screen the search button opens the palette', async ({ page }) => {
  await page.setViewportSize({ width: 400, height: 800 });
  await page.goto('datasets');
  await trigger(page).click();
  await expect(box(page)).toBeFocused();
  // While the dialog is open the page behind it is hidden from the accessibility tree: the button is found by its id.
  await expect(page.locator('#lx-search-trigger')).toHaveAttribute('aria-expanded', 'true');
  await page.keyboard.press('Escape');
  await expect(dialog(page)).toHaveCount(0);
  await expect(trigger(page)).toBeFocused();
});

test('passes axe with the palette open', async ({ page }) => {
  const county = uniqueCounty();
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('datasets');
  await open(page);
  await box(page).fill(county.name.slice(0, 2));
  await expect(page.getByRole('listbox')).toBeVisible();
  await expect(page.locator('.status[aria-live="polite"]')).toHaveText(/\d+ results?/);
  await audit(page);
});

/** The built chunk that defines the deferred search button (`lx-global-search`), from the English build. */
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
