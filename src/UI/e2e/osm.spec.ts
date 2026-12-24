import { expect, mapReady, published, test } from './fixtures';
import type { Page } from '@playwright/test';

// OpenStreetMap layers and datasets: a separate ODbL artifact (ADR-0018). The attribution "© OpenStreetMap
// contributors" must be visible with the layer, and the whole data must be downloadable.

const panel = (page: Page) => page.locator('.layers');
const card = (page: Page) => page.getByRole('complementary', { name: 'Map feature details' });

test('shows an OSM pharmacy with its municipality, the ODbL attribution and the whole layer as a download', async ({
  page,
}) => {
  const layer = published.overlay('ro-osm-pharmacies-points');
  const pharmacy = published
    .features(layer.id)
    .find((f) => f.properties['openingHours'] !== null && f.properties['uat'] !== null)!;
  const [lng, lat] = pharmacy.geometry.coordinates as [number, number];

  await page.goto(
    `gods-eye?layer=none&overlays=${layer.id}&view=${lng},${lat},15&feature=${layer.id}/${pharmacy.id}`,
  );
  await mapReady(page);

  await expect(card(page).getByRole('heading', { level: 2 })).toHaveText(
    String(pharmacy.properties['name']),
  );
  await expect(card(page)).toContainText(String(pharmacy.properties['municipality']));
  // The municipality links its place page (ADR-0013, 2026-12-04 amendment: every point names its UAT).
  const placeLink = card(page).getByRole('link', {
    name: String(pharmacy.properties['municipality']),
    exact: true,
  });
  await expect(placeLink).toHaveAttribute(
    'href',
    new RegExp(`/places/${String(pharmacy.properties['uat'])}$`),
  );
  await expect(card(page)).toContainText('© OpenStreetMap contributors');
  // The layer's own credit (the nearby-points list under the card credits its points too, wave A).
  await expect(
    card(page)
      .getByRole('region', { name: 'About this layer' })
      .getByRole('link', { name: 'Open Database License 1.0' }),
  ).toHaveAttribute('href', 'https://opendatacommons.org/licenses/odbl/1-0/');

  // The map's attribution control names OSM, linked to the copyright page, while the layer is on.
  await expect(
    page.locator(
      '.maplibregl-ctrl-attrib-inner a[href="https://www.openstreetmap.org/copyright"]',
      {
        hasText: '© OpenStreetMap contributors',
      },
    ),
  ).toHaveCount(1);

  const download = panel(page).locator('.overlay-download a[download]');
  await expect(download).toHaveAttribute(
    'href',
    new RegExp(`${layer.path.replace(/\//g, '\\/')}$`),
  );
});

test('states the ODbL licence of the pharmacies-per-inhabitant dataset on its page', async ({
  page,
}) => {
  const dataset = published.dataset('ro-osm-pharmacies-per-10k');
  // The licence and the attributions are on the dataset page's Sources tab (UX wave 3).
  await page.goto(`datasets/${dataset.id}?tab=sources`);

  await expect(page.locator('.own-licence')).toContainText('Open Database License 1.0');
  await expect(page.getByText(`“${published.attribution('osm')}”`)).toBeVisible();
});

test('shows municipalities with no pharmacy mapped as hatched, flagged and unranked, not as measured zeros', async ({
  page,
}) => {
  // ADR-0027: the catalog flags each such 0 as a coverage gap; the app reads the flag, not the dataset id.
  const dataset = published.dataset('ro-osm-pharmacies-per-10k');
  const gap = dataset.flags!.find((f) => f.coverageGap)!;
  const indicator = dataset.indicators[0];
  const uats = published.entities().filter((e) => e.level === 'lau');
  const unique = (id: string) => {
    const name = uats.find((e) => e.id === id)?.name;
    return name !== undefined && uats.filter((e) => e.name === name).length === 1;
  };
  const flagged = published.rows(dataset.id).find((r) => r[4] === gap.code && unique(r[1]))!;
  const name = uats.find((e) => e.id === flagged[1])!.name;

  await page.goto(`explore?dataset=${dataset.id}&indicator=${indicator.id}&level=lau`);
  await mapReady(page);

  const legend = page.locator('lx-map-legend');
  const label = gap.label!.charAt(0).toUpperCase() + gap.label!.slice(1);
  await expect(legend.locator('li.gap')).toHaveText(label);
  // The classes come from the mapped values only, so they no longer collapse to two.
  expect(await legend.locator('li:not(.gap)').count()).toBeGreaterThan(4);

  await page.getByLabel('Filter municipalities by name').fill(name);
  const row = page.locator('lx-geo-value-table tbody tr', { hasText: name }).first();
  await expect(row.locator('td.mat-column-rank')).toHaveText('–');
  await expect(row.locator('lx-value-flag')).toContainText(gap.label!);
  await expect(page.locator('lx-geo-value-table .gap-note')).toContainText(`“${gap.label}”`);
});
