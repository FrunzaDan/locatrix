import type { Page } from '@playwright/test';
import { audit } from './axe';
import { expect, mapReady, param, published, test } from './fixtures';

// The dataset page's tabs and Overview (UX wave 3, ADR-0079): `?tab=` names the tab (none for the Overview), every
// panel stays in the page, and the Overview maps a key indicator with links to the places.

/** A published dataset with values at a mapped level and an indicator with a better side (no level id in the test). */
function mappedDataset() {
  const levels = published.catalog().countries[0].levels;
  const mapped = new Set(levels.filter((l) => l.hasBoundaries).map((l) => l.id));
  const dataset = published
    .catalog()
    .datasets.find(
      (d) =>
        d.status !== 'failed' &&
        d.geoLevels.some((l) => mapped.has(l)) &&
        d.indicators.some((i) => i.direction && !i.categories),
    );
  if (!dataset) {
    throw new Error('No published dataset with a mapped level and a direction');
  }
  return dataset;
}

function tab(page: Page, id: string) {
  return {
    link: page.locator(`[data-testid="dataset-tabs"] a[data-tab="${id}"]`),
    panel: page.locator(`#dataset-tab-panels > div.tab-panel[data-tab-panel="${id}"]`),
  };
}

test('opens on the Overview: a map, the facts, the spread, the ends, the coverage and the indicators', async ({
  page,
}) => {
  const dataset = mappedDataset();
  await page.goto(`datasets/${dataset.id}`);
  const overview = tab(page, 'overview');
  await expect(overview.link).toHaveAttribute('aria-current', 'page');
  await expect(overview.panel).toBeVisible();
  await mapReady(page);
  for (const heading of [
    'At a glance',
    'How the values spread',
    'Highest and lowest',
    'Coverage',
  ]) {
    await expect(overview.panel.getByRole('heading', { name: heading })).toBeVisible();
  }
  // The highest place links to its page.
  const first = overview.panel.locator('lx-dataset-ends li a').first();
  await expect(first).toHaveAttribute('href', /\/places\//);
  // A spread column lists its places as links.
  await overview.panel.locator('lx-dataset-spread .column:not([disabled])').first().click();
  await expect(overview.panel.locator('lx-dataset-spread .list a').first()).toHaveAttribute(
    'href',
    /\/places\//,
  );
  await audit(page);
});

test('switches tabs through the address and keeps every panel in the page', async ({ page }) => {
  const dataset = mappedDataset();
  await page.goto(`datasets/${dataset.id}`);
  const sources = tab(page, 'sources');
  await sources.link.click();
  await expect(sources.link).toHaveAttribute('aria-current', 'page');
  await expect(sources.panel).toBeVisible();
  await expect.poll(() => param(page, 'tab')).toBe('sources');
  await expect(tab(page, 'overview').panel).toBeHidden();
  await page.goBack();
  await expect(tab(page, 'overview').panel).toBeVisible();
  await expect.poll(() => param(page, 'tab')).toBeNull();
});

test('an indicator card links to its row on the Indicators tab', async ({ page }) => {
  const dataset = mappedDataset();
  const indicator = dataset.indicators[0];
  await page.goto(`datasets/${dataset.id}`);
  await page.locator('lx-dataset-indicator-cards a.name').first().click();
  await expect(tab(page, 'indicators').panel).toBeVisible();
  await expect(page.locator(`#indicator-${indicator.id}`)).toBeVisible();
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  // UX wave 4 (`phone`): a compact tab strip with arrow links to the previous and next tab, and a touch swipe on the
  // panels (synthetic pointer events: Playwright has no touch swipe) opens the next or previous tab.
  test('the tab strip has previous and next links, and a swipe changes tab', async ({ page }) => {
    const dataset = mappedDataset();
    await page.goto(`datasets/${dataset.id}`);
    await expect(page.locator('a[data-step="previous"]')).toHaveCount(0);
    const next = page.locator('a[data-step="next"]');
    await expect(next).toHaveAccessibleName('Next tab: Indicators');
    expect((await next.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await next.click();
    await expect(tab(page, 'indicators').link).toHaveAttribute('aria-current', 'page');
    await expect.poll(() => param(page, 'tab')).toBe('indicators');
    await expect(page.locator('a[data-step="previous"]')).toHaveAccessibleName(
      'Previous tab: Overview',
    );

    const panels = page.locator('#dataset-tab-panels');
    const touch = { pointerType: 'touch', isPrimary: true, pointerId: 7, clientY: 400 };
    await panels.dispatchEvent('pointerdown', { ...touch, clientX: 300 });
    await panels.dispatchEvent('pointerup', { ...touch, clientX: 120, clientY: 410 });
    await expect(tab(page, 'sources').panel).toBeVisible();
    await expect.poll(() => param(page, 'tab')).toBe('sources');
    await panels.dispatchEvent('pointerdown', { ...touch, clientX: 100 });
    await panels.dispatchEvent('pointerup', { ...touch, clientX: 280 });
    await expect(tab(page, 'indicators').panel).toBeVisible();
    await audit(page);
  });
});
