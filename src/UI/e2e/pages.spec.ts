import { expect, formatted, mapReady, published, test } from './fixtures';

// Every page renders from the published data and its main interaction works. Values are read from the data.

test('dashboard shows data freshness and KPIs', async ({ page }) => {
  await page.goto('dashboard');
  await expect(page.getByText('Data freshness')).toBeVisible();
  await expect(page.locator('lx-kpi-card').nth(2)).toBeVisible();
});

test('the dashboard lists the newest changes from the changelog, linked to their pages', async ({
  page,
}) => {
  const { datasets, overlays = [] } = published.catalog();
  // Keyed by "<kind>/<id>": changelog entries carry their kind as a plain string.
  const listed = new Map<string, string>([
    ...datasets.map((d) => [`dataset/${d.id}`, d.title] as const),
    ...overlays.map((o) => [`overlay/${o.id}`, o.title] as const),
  ]);
  // The card's first line: the newest changelog entry the catalog still lists (datasets and map layers alike).
  const newest = published.changelog().entries.find((e) => listed.has(`${e.kind}/${e.id}`));
  if (!newest) {
    throw new Error('The published changelog names nothing the catalog lists');
  }
  await page.goto('dashboard');
  const card = page.locator('.recent');
  await expect(card.getByRole('heading', { name: 'Recently changed' })).toBeVisible();
  await expect(card.locator(`time[datetime="${newest.date}"]`).first()).toBeVisible();
  const title = listed.get(`${newest.kind}/${newest.id}`);
  await card.getByRole('link', { name: title, exact: true }).first().click();
  if (newest.kind === 'dataset') {
    await expect(page).toHaveURL(new RegExp(`/datasets/${newest.id}$`));
    // The date is on the Details tab (the Overview says it as "Updated").
    await page.locator('[data-testid="dataset-tabs"] a[data-tab="details"]').click();
    await expect(page.getByText('Last changed', { exact: true })).toBeVisible();
  } else {
    await expect(page).toHaveURL(new RegExp(`/gods-eye\\?.*overlays=${newest.id}`));
  }
});

test('the dashboard has a tile per catalog category with its dataset count', async ({ page }) => {
  const { datasets, categories: infos = [] } = published.catalog();
  // One tile per top-level category; a child's datasets count in its parent's tile (ADR-0047).
  const top = (id: string) => infos.find((c) => c.id === id)?.parent ?? id;
  const categories = [...new Set(datasets.map((d) => top(d.category)))];
  await page.goto('dashboard');
  const tiles = page.locator('.categories .tile');
  await expect(tiles).toHaveCount(categories.length);
  const first = categories.sort()[0];
  const count = datasets.filter((d) => top(d.category) === first).length;
  await expect(tiles.first()).toContainText(String(count));
  // A tile's heading links to the category's page (UX wave 3); its counts to the dataset list filtered on it.
  await expect(tiles.first().getByRole('heading', { level: 3 }).getByRole('link')).toHaveAttribute(
    'href',
    new RegExp(`/categories/${first}$`),
  );
  await tiles.first().locator('.counts a').click();
  await expect(page).toHaveURL(new RegExp(`datasets\\?category=${encodeURIComponent(first)}`));
  await expect(page.locator('lx-dataset-list-page .card')).toHaveCount(count);
});

test('the dashboard lists the biggest movers, marked computed with both periods', async ({
  page,
}) => {
  await page.goto('dashboard');
  const card = page.locator('.movers article').first();
  await expect(card).toBeVisible();
  await expect(card.locator('.lx-card-subtitle')).toContainText(/\(computed\)/);
  await expect(card.locator('.lx-card-subtitle')).toContainText(/\d{4}.*\d{4}/);
  await expect(card.locator('lx-bar-list li').first()).toBeVisible();
  await expect(card.locator('.note')).toContainText('(b − a) / a × 100');
});

test('explore maps an indicator and opens a county with its trend', async ({ page }) => {
  await page.goto('explore?dataset=ro-registered-unemployment&indicator=unemployment_rate');
  await mapReady(page);
  await page.getByLabel('Filter counties by name').fill('vaslui');
  await page.getByRole('cell', { name: 'Vaslui', exact: true }).click();
  await expect(
    page.locator('lx-entity-panel').getByRole('heading', { name: 'Vaslui' }),
  ).toBeVisible();
  await expect(page.locator('lx-entity-panel lx-line-chart canvas')).toBeVisible();
});

test('colours an indicator with a direction as better or worse than the national value', async ({
  page,
}) => {
  // Lower is better for the unemployment rate (catalog `direction`); the reference is the national value.
  const dataset = published.dataset('ro-registered-unemployment');
  const indicator = dataset.indicators.find((i) => i.id === 'unemployment_rate');
  expect(indicator?.direction).toBe('lower-is-better');
  const country = published.entities().find((e) => e.level === 'country');
  const vaslui = published.entity('nuts3', 'Vaslui');
  const rows = published.rows(dataset.id).filter((r) => r[0] === 'unemployment_rate');
  const period = rows
    .filter((r) => r[1] === vaslui.id)
    .map((r) => r[2])
    .sort()
    .at(-1);
  const national = rows.find((r) => r[1] === country?.id && r[2] === period)?.[3];
  const value = rows.find((r) => r[1] === vaslui.id && r[2] === period)?.[3];
  if (national === undefined || value === undefined || !country) {
    throw new Error('The published data has no national or Vaslui unemployment rate');
  }
  const verdict = value < national ? 'Better' : value > national ? 'Worse' : 'Same';

  await page.goto(`explore?dataset=${dataset.id}&indicator=unemployment_rate`);
  await mapReady(page);
  const legend = page.locator('lx-map-legend');
  // The reference line; the distribution strip below it names the country's value too.
  await expect(legend.locator('div.reference')).toContainText(
    `${country.name}: ${formatted(national, 2)}`,
  );
  await expect(legend.getByText(`Better than ${country.name}`)).toBeVisible();
  await expect(legend.getByText(`Worse than ${country.name}`)).toBeVisible();

  // Ranks follow the direction: 1 = the lowest rate (best). Counted from the published county values.
  await expect(page.getByRole('columnheader', { name: /Rank \(1 = best\)/ })).toBeVisible();
  const counties = new Set(
    published
      .entities()
      .filter((e) => e.level === 'nuts3')
      .map((e) => e.id),
  );
  const countyValues = rows.filter((r) => counties.has(r[1]) && r[2] === period).map((r) => r[3]);
  const rank = 1 + countyValues.filter((v) => v < value).length;
  const ordinal =
    rank === 1
      ? ''
      : `${rank}${rank % 100 >= 11 && rank % 100 <= 13 ? 'th' : (['th', 'st', 'nd', 'rd'][rank % 10] ?? 'th')} `;

  await page.getByLabel('Filter counties by name').fill('vaslui');
  await page.getByRole('cell', { name: 'Vaslui', exact: true }).click();
  await expect(page.locator('lx-entity-panel')).toContainText(
    `${ordinal}best of ${countyValues.length}`,
  );
  await expect(
    page
      .locator('lx-entity-panel .comparison')
      .getByText(new RegExp(`${verdict} (than|as) ${country.name} \\(${formatted(national, 2)}`)),
  ).toBeVisible();
});

test('datasets can be searched and every published dataset is listed', async ({ page }) => {
  const listed = published.catalog().datasets.filter((d) => d.status !== 'failed');
  await page.goto('datasets');
  await expect(page.locator('.card')).toHaveCount(listed.length);
  await page.getByLabel('Search datasets, indicators, tags').fill('unemployment');
  await expect(page.locator('.card')).toHaveCount(
    // The fields the page searches: title, description, category, tags and indicator names.
    listed.filter((d) =>
      /unemployment/i.test(
        [d.title, d.description, d.category, ...d.tags, ...d.indicators.map((i) => i.name)].join(
          ' ',
        ),
      ),
    ).length,
  );
});

test('a derived dataset shows its formula, inputs and every source', async ({ page }) => {
  const dataset = published.dataset('ro-education-per-capita');
  // The dataset page's tabs (UX wave 3): the formula in Indicators, the sources in Sources, the notes in Details.
  await page.goto(`datasets/${dataset.id}?tab=indicators`);
  await expect(page.getByRole('heading', { name: dataset.title })).toBeVisible();
  await expect(
    page.getByText(`Computed by Locatrix: ${dataset.indicators[0].formula}`),
  ).toBeVisible();
  await page.locator('[data-testid="dataset-tabs"] a[data-tab="sources"]').click();
  for (const source of ['School network', 'SIRUTA register', 'INS TEMPO-Online']) {
    await expect(page.getByRole('link', { name: new RegExp(source) }).first()).toBeVisible();
  }
  await page.locator('[data-testid="dataset-tabs"] a[data-tab="details"]').click();
  await expect(page.getByText(/Computed by Locatrix from: ro-school-network/)).toBeVisible();
});

test('analytics compares places and computes a correlation', async ({ page }) => {
  await page.goto('analytics');
  await expect(page.locator('lx-compare-panel lx-line-chart canvas')).toBeVisible();
  const input = page.getByPlaceholder('Type to add a place…');
  await input.fill('timis');
  await page.getByRole('option', { name: 'Timiș' }).first().click();
  await page.getByRole('tab', { name: /Correlation \(2D\)/ }).click();
  await expect(page.getByText('Pearson r', { exact: true })).toBeVisible();
  await expect(page.locator('lx-scatter-chart canvas')).toBeVisible();
});

test('data operations lists sources, licences and build issues', async ({ page }) => {
  await page.goto('admin');
  await expect(page.getByText('Sources and licences')).toBeVisible();
  await expect(page.getByText('ro-education-per-capita').first()).toBeVisible();
});

test('the national education ratio matches the published value', async ({ page }) => {
  const value = published.value(
    'ro-education-per-capita',
    'education_units_per_1000',
    'RO',
    '2025-2026',
  );
  await page.goto('explore?dataset=ro-education-per-capita&indicator=education_units_per_1000');
  await expect(page.locator('.national .value')).toContainText(formatted(value, 2));
  await expect(page.getByText(/Computed by Locatrix: education units/)).toBeVisible();
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('the navigation opens from the menu button', async ({ page }) => {
    await page.goto('dashboard');
    await page.getByRole('button', { name: 'Toggle navigation' }).click();
    await expect(page.getByRole('link', { name: "God's Eye" })).toBeVisible();
  });
});

test('the map falls back to boundaries only when the basemap cannot be reached', async ({
  page,
}) => {
  test.skip(process.env['E2E_NETWORK'] === '1', 'the basemap is reachable in this run');
  await page.goto('explore?dataset=ro-population-nuts3&indicator=population');
  await mapReady(page);
  const box = (await page.locator('canvas.maplibregl-canvas').boundingBox())!;
  // Counties are still drawn and interactive without the basemap.
  await expect
    .poll(async () => {
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      return page.locator('.lx-map-popup').count();
    })
    .toBeGreaterThan(0);
});
