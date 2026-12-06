import { audit } from './axe';
import { expect, param, published, test } from './fixtures';

// The Analytics "Groups" tab (wave 19, agent G): an example sets every key of the tab, the within-size-band toggle
// writes `gwithin`, a bad grouping falls back with a notice. Expected groups and counts come from the published data.

const PNDL = 'ro-pndl-allocations/pndl2_allocated';
const PARTY = 'ro-mayor-party/mayor_party';
const TURNOUT = 'ro-turnout-local/turnout';

/** Ids of the municipalities (lau) with a value of an indicator at a period. */
function placesWith(datasetId: string, indicatorId: string, period: string): Set<string> {
  const lau = new Set(
    published
      .entities()
      .filter((e) => e.level === 'lau')
      .map((e) => e.id),
  );
  return new Set(
    published
      .rows(datasetId)
      .filter((r) => r[0] === indicatorId && r[2] === period && lau.has(r[1]))
      .map((r) => r[1]),
  );
}

test('an example sets every key of the tab and draws the groups, largest first', async ({
  page,
}) => {
  await page.goto('analytics?tab=groups');
  const panel = page.locator('lx-groups-panel');
  await panel
    .getByRole('button', { name: "Does government money follow the mayor's party?" })
    .click();
  await expect.poll(() => param(page, 'gind')).toBe(PNDL);
  expect(param(page, 'gperiod')).toBe('2018-10');
  expect(param(page, 'glevel')).toBe('lau');
  expect(param(page, 'gby')).toBe(PARTY);
  expect(param(page, 'gbyperiod')).toBe('2016');
  expect(param(page, 'gvalues')).toBe('capita');
  expect(param(page, 'gwithin')).toBe('1');
  await expect(panel.locator('lx-strip-chart canvas').first()).toBeVisible();
  await expect(panel.locator('.look-for')).toContainText('PNDL II');
  // The first group is the party with the most municipalities among those with an allocation.
  const funded = placesWith('ro-pndl-allocations', 'pndl2_allocated', '2018-10');
  const counts = new Map<number, number>();
  for (const r of published.rows('ro-mayor-party')) {
    if (r[0] === 'mayor_party' && r[2] === '2016' && funded.has(r[1])) {
      counts.set(r[3], (counts.get(r[3]) ?? 0) + 1);
    }
  }
  const [largest] = [...counts].sort((a, b) => b[1] - a[1])[0];
  const categories = published.dataset('ro-mayor-party').indicators[0].categories as {
    code: number;
    label: string;
  }[];
  const label = categories.find((c) => c.code === largest)!.label;
  await expect(panel.locator('.groups-table tbody tr').first().locator('th')).toHaveText(label);
  await expect(panel.locator('.groups-table tbody tr').first()).toContainText('Largest group');
  await expect(panel.getByRole('heading', { name: 'Within the same size band' })).toBeVisible();
  await expect(panel.locator('.within-table tbody tr')).toHaveCount(
    await panel.locator('.groups-table tbody tr').count(),
  );
  await expect(panel.locator('lx-source-attribution')).toContainText(
    published.attribution('mdlpa-programmes-ogl'),
  );
  await audit(page);
});

test('urban and rural groups, and the within toggle in the URL', async ({ page }) => {
  await page.goto(`analytics?tab=groups&gind=${TURNOUT}&gperiod=2024&glevel=lau&gby=urban`);
  const panel = page.locator('lx-groups-panel');
  const voted = placesWith('ro-turnout-local', 'turnout', '2024');
  const urban = (published.entities() as { id: string; urban?: boolean }[]).filter(
    (e) => voted.has(e.id) && e.urban !== undefined,
  );
  const towns = urban.filter((e) => e.urban).length;
  const rows = panel.locator('.groups-table tbody tr');
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0).locator('th')).toHaveText('Rural');
  await expect(rows.nth(0).locator('td').first()).toHaveText(
    (urban.length - towns).toLocaleString('en'),
  );
  await expect(rows.nth(1).locator('td').first()).toHaveText(towns.toLocaleString('en'));
  await expect(panel.locator('.within-table')).toHaveCount(0);
  await panel.getByRole('checkbox', { name: 'Compare within the same size band' }).check();
  await expect.poll(() => param(page, 'gwithin')).toBe('1');
  await expect(panel.locator('.within-table tbody tr')).toHaveCount(2);
  await panel.getByRole('checkbox', { name: 'Compare within the same size band' }).uncheck();
  await expect.poll(() => param(page, 'gwithin')).toBeNull();
  await expect(page.locator('lx-link-notice .link-notice')).toHaveCount(0);
});

test('a grouping the level does not have falls back with a notice', async ({ page }) => {
  await page.goto(`analytics?tab=groups&gind=${TURNOUT}&gperiod=2024&glevel=lau&gby=nope`);
  await expect(page.locator('lx-link-notice .link-notice')).toContainText(
    '“nope” is not an available grouping',
  );
  await expect.poll(() => param(page, 'gby')).toBe('region');
  await expect(page.locator('lx-groups-panel lx-strip-chart canvas').first()).toBeVisible();
});
