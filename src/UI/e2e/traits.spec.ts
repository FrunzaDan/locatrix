import type { Page } from '@playwright/test';
import { audit } from './axe';
import { expect, mapReady, published, test, withRows } from './fixtures';
import { readObservations } from '../src/app/core/data/observation-table';
import type {
  ObservationRow,
  ObservationsArtifact,
  ObservationsFile,
} from '../src/app/interfaces/observations';

// Indicator traits in the app (ADR-0048 sensitive data, category values and full bars; ADR-0041 model band). The
// published data has no indicator with these fields yet (wave 15 publishes them), so this spec marks three published
// datasets in the catalog the browser receives and, for the categorical map and the band, replaces their values with
// fixture values. Nothing here is a published number: the fixtures only drive the app's rules.

const CATEGORICAL = 'ro-anmcs-accredited-share';
const PARTS = 'ro-anmcs-hospital-accreditation';
const BANDED = 'ro-fertility-nuts3';
const PARTIES = [
  { code: 1, label: 'Party A' },
  { code: 2, label: 'Party B' },
  { code: 3, label: 'Independent' },
];
const BAND_LABEL = '10th–90th percentile of the models (fixture)';

interface Indicator {
  id: string;
  name: string;
  direction?: string;
  [key: string]: unknown;
}
interface Dataset {
  id: string;
  indicators: Indicator[];
}

/** Marks the three datasets in the catalog and serves fixture values for two of them. */
async function withTraits(page: Page): Promise<void> {
  await page.route('**/data/catalog.json', async (route) => {
    const response = await route.fetch();
    const catalog = (await response.json()) as { datasets: Dataset[] };
    for (const dataset of catalog.datasets) {
      if (dataset.id === CATEGORICAL) {
        const [share] = dataset.indicators;
        delete share.direction;
        Object.assign(share, {
          name: "Mayor's party (fixture)",
          unit: '',
          decimals: 0,
          sensitivity: 'civic',
          categories: PARTIES,
        });
      }
      if (dataset.id === PARTS) {
        for (const indicator of dataset.indicators) {
          if (/^hospitals_category_/.test(indicator.id)) {
            indicator['partOf'] = 'hospitals_with_category';
          }
        }
      }
      if (dataset.id === BANDED) {
        const rate = dataset.indicators.find((i) => i.id === 'total_fertility_rate')!;
        rate['band'] = { low: 'tfr_low', high: 'tfr_high', label: BAND_LABEL };
        dataset.indicators.push(
          { ...rate, id: 'tfr_low', name: 'Fertility, low bound (fixture)', band: undefined },
          { ...rate, id: 'tfr_high', name: 'Fertility, high bound (fixture)', band: undefined },
        );
      }
    }
    await route.fulfill({ response, json: catalog });
  });
  await page.route(`**/data/datasets/${CATEGORICAL}/observations.json`, async (route) => {
    const response = await route.fetch();
    const body = (await response.json()) as ObservationsFile;
    const { rows } = readObservations<ObservationsArtifact>(CATEGORICAL, body);
    // Each place's code from its position, so the three categories all show (fixture values, not published ones).
    const geos = [...new Set(rows.map((r) => r[1]))].sort();
    const coded = rows.map((r): ObservationRow => [r[0], r[1], r[2], (geos.indexOf(r[1]) % 3) + 1]);
    await route.fulfill({ response, json: withRows(body, coded) });
  });
  await page.route(`**/data/datasets/${BANDED}/observations.json`, async (route) => {
    const response = await route.fetch();
    const body = (await response.json()) as ObservationsFile;
    const { rows } = readObservations<ObservationsArtifact>(BANDED, body);
    const rates = rows.filter((r) => r[0] === 'total_fertility_rate');
    const banded = [
      ...rows,
      ...rates.map((r): ObservationRow => ['tfr_low', r[1], r[2], Math.round(r[3] * 80) / 100]),
      ...rates.map((r): ObservationRow => ['tfr_high', r[1], r[2], Math.round(r[3] * 120) / 100]),
    ];
    await route.fulfill({ response, json: withRows(body, banded) });
  });
}

const county = () => published.entity('nuts3', 'Cluj');
const sourceOf = (datasetId: string) =>
  published.catalog().sources.find((s) =>
    (
      published.catalog().datasets.find((d) => d.id === datasetId) as unknown as {
        sourceIds: string[];
      }
    ).sourceIds.includes(s.id),
  )!;

test('a categorical map: qualitative legend with labels, no ranks, the note once and the source', async ({
  page,
}) => {
  await withTraits(page);
  const indicator = published.dataset(CATEGORICAL).indicators[0].id;
  await page.goto(`explore?dataset=${CATEGORICAL}&indicator=${indicator}&level=nuts3`);
  await mapReady(page);
  const legend = page.locator('lx-map-legend').first();
  await expect(legend.locator('li')).toHaveText(['Party A', 'Party B', 'Independent', 'No data']);
  await expect(legend.locator('p.note')).toHaveText(
    'An election result; shown in neutral colours, not ranked.',
  );
  // No distribution strip, no better/worse groups.
  await expect(legend.locator('lx-distribution-strip')).toHaveCount(0);
  await expect(legend.locator('.group')).toHaveCount(0);
  // The table prints labels and has no rank column.
  const table = page.locator('lx-geo-value-table').first();
  await expect(table.locator('th.rank')).toHaveCount(0);
  await expect(table.locator('td.num').first()).toHaveText(/^\s*(Party A|Party B|Independent)\s*$/);
  // The map's values are credited to their source.
  await expect(page.locator('.map-footer lx-source-attribution')).toContainText(
    sourceOf(CATEGORICAL).attribution,
  );
  // The selected place says its party in words, with no rank and no trend line of codes.
  const place = county();
  await page.goto(
    `explore?dataset=${CATEGORICAL}&indicator=${indicator}&level=nuts3&place=${place.id}`,
  );
  const panel = page.locator('lx-entity-panel');
  await expect(panel.locator('.value')).toHaveText(/^\s*(Party A|Party B|Independent)\s*$/);
  await expect(panel).not.toContainText(/highest|best of/i);
  await expect(panel.locator('lx-line-chart')).toHaveCount(0);
  await expect(panel.locator('.trait-note')).toHaveCount(1);
  await audit(page);
});

test('a full bar of every part in the dossier: keyboard text, table fallback and the source', async ({
  page,
}) => {
  await withTraits(page);
  const place = county();
  await page.goto(`gods-eye?layer=${PARTS}/hospitals_with_category&place=${place.id}`);
  const parts = published
    .dataset(PARTS)
    .indicators.filter((i) => /^hospitals_category_/.test(i.id));
  // The real catalog has other parts-of-a-whole datasets (census, APIA): pick this dataset's bar by its first part.
  const bar = page
    .locator('lx-place-dossier lx-composition-bar')
    .filter({ has: page.locator('.key .label', { hasText: parts[0].name }) });
  await expect(bar).toHaveCount(1);
  await expect(bar.locator('.key .label')).toHaveText(parts.map((p) => p.name));
  const segments = bar.locator('.bar .segment');
  expect(await segments.count()).toBeGreaterThan(0);
  // Keyboard: a segment takes the focus and says its part, count and computed share.
  await segments.first().focus();
  await expect(bar.locator('.focus-line')).toContainText(
    /: [\d,]+ \([\d.]+% of the total, computed\)/,
  );
  await expect(bar.locator('table caption')).toContainText('Hospitals');
  await expect(bar.locator('table thead th')).toHaveText([
    'Part',
    'Count',
    'Share of the total (computed)',
  ]);
  // Credited once for the dataset's group, not under each bar (ADR-0124).
  await expect(
    page
      .locator('lx-place-dossier section')
      .filter({ has: page.locator('lx-composition-bar .key .label', { hasText: parts[0].name }) })
      .locator('lx-source-attribution'),
  ).toContainText(sourceOf(PARTS).attribution);
  await audit(page);
});

test('a model band: drawn around the trend line with its label, its bounds never offered alone', async ({
  page,
}) => {
  await withTraits(page);
  const place = county();
  await page.goto(
    `explore?dataset=${BANDED}&indicator=total_fertility_rate&level=nuts3&place=${place.id}`,
  );
  const panel = page.locator('lx-entity-panel');
  await expect(panel.locator('lx-line-chart .band-note')).toHaveText(`Shaded band: ${BAND_LABEL}`);
  await expect(panel).not.toContainText(/confidence/i);
  // The bounds are published indicators but no picker offers them on their own.
  await page.getByRole('combobox', { name: 'Indicator', exact: true }).click();
  await expect(page.getByRole('option', { name: 'Fertility, low bound (fixture)' })).toHaveCount(0);
  await expect(page.locator('mat-option').first()).toBeVisible();
  await page.keyboard.press('Escape');
  // Analytics' compare draws the band around each place's line and says it in the image footer's caveats.
  await page.goto(`analytics?indicator=${BANDED}/total_fertility_rate&places=${place.id}`);
  await expect(page.locator('lx-compare-panel lx-line-chart .band-note')).toHaveText(
    `Shaded band: ${BAND_LABEL}`,
  );
  await audit(page);
});
