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
