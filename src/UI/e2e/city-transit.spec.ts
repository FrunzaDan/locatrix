import { audit } from './axe';
import { expect, formatted, mapReady, published, test } from './fixtures';

// City public transport from static GTFS feeds (wave 17 G, ADR-0054). Expected numbers come from the published rows:
// a municipality a feed serves has a value, one without a feed has none (never 0), and the feeds' gap in licence is
// named in the credits.

const DATASET = 'ro-city-transit';
const INDICATOR = 'transit_departures_weekday';

test('explore shows a served municipality, leaves out one without a feed, and passes axe', async ({
  page,
}) => {
  const dataset = published.dataset(DATASET);
  const period = dataset.periods[dataset.periods.length - 1];
  const rows = published.rows(DATASET);
  const served = published.entity('lau', 'Municipiul Cluj-Napoca');
  const value = published.value(DATASET, INDICATOR, served.id, period);
  const unserved = published.entity('lau', 'Municipiul Aiud');
  expect(rows.some((r) => r[1] === unserved.id)).toBe(false);

  await page.goto(`explore?dataset=${DATASET}&indicator=${INDICATOR}&level=lau&period=${period}`);
  await mapReady(page);

  const table = page.locator('lx-geo-value-table');
  const filter = table.getByPlaceholder('Filter by name');
  await filter.fill(served.name);
  await expect(table.locator('tr', { hasText: served.name }).first()).toContainText(
    formatted(value, 1),
  );
  await filter.fill(unserved.name);
  await expect(table.locator('tr', { hasText: formatted(0, 1) })).toHaveCount(0);

  await expect(page.locator('body')).toContainText('licence not stated');
  await audit(page);
});
