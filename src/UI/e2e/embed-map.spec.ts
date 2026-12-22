import { audit } from './axe';
import { expect, mapReady, published, test } from './fixtures';

// /embed/map (wave 11, roadmap D7): the map for other sites to frame, outside the shell.

const SCHOOLS = 'dataset=ro-school-network&indicator=education_units';

test('shows the map, legend and credits without the shell, and links to Explore with the same query', async ({
  page,
}) => {
  const requests: string[] = [];
  page.on('request', (r) => requests.push(r.url()));
  await page.goto(`embed/map?${SCHOOLS}&level=nuts3`);
  await mapReady(page);

  // No shell: no navigation, no search, no menu button.
  await expect(page.locator('lx-shell')).toHaveCount(0);
  await expect(page.getByRole('navigation')).toHaveCount(0);
  await expect(page.getByRole('search')).toHaveCount(0);
  await expect(page.getByRole('combobox')).toHaveCount(0);

  const dataset = published.catalog().datasets.find((d) => d.id === 'ro-school-network')!;
  await expect(page.locator('lx-map-legend')).toBeVisible();
  await expect(page.locator('lx-map-legend')).toContainText(
    dataset.indicators.find((i) => i.id === 'education_units')!.name,
  );
  await expect(page.locator('lx-source-attribution')).not.toBeEmpty();
  await expect(page.locator('lx-data-disclaimer')).toContainText('Not affiliated');
  await expect(page.locator('.notice')).toHaveCount(0);

  const link = page.getByRole('link', { name: /^View on Clar/ });
  await expect(link).toHaveAttribute('target', '_blank');
  await expect(link).toHaveAttribute('rel', /noopener/);
  const url = new URL((await link.getAttribute('href'))!);
  expect(url.origin).toBe(new URL(page.url()).origin);
  expect(url.pathname).toBe(new URL('../explore', page.url()).pathname);
  expect(url.searchParams.get('dataset')).toBe('ro-school-network');
  expect(url.searchParams.get('indicator')).toBe('education_units');
  expect(url.searchParams.get('level')).toBe('nuts3');
  expect(url.searchParams.get('period')).toBeTruthy();

  // No tracking: no request leaves the app's own origin except the basemap's and tiles (none to an analytics host).
  expect(
    requests.filter((u) => /analytics|gtag|googletagmanager|matomo|plausible/i.test(u)),
  ).toEqual([]);
  expect(await page.evaluate(() => document.cookie)).toBe('');

  await audit(page);
});

test('a bad parameter falls back like Explore and says so', async ({ page }) => {
  await page.goto(`embed/map?${SCHOOLS}&level=nowhere&period=1066`);
  await mapReady(page);
  const notice = page.locator('.notice');
  await expect(notice).toContainText('nowhere');
  await expect(notice).toContainText('1066');
  await audit(page);
});

test('a place can be selected with the keyboard, in the frame and in the link to Explore', async ({
  page,
}) => {
  await page.goto(`embed/map?${SCHOOLS}&level=nuts3&place=nowhere`);
  await mapReady(page);
  await expect(page.locator('.notice')).toContainText('“nowhere” is not a place on this map.');
  await page.getByRole('application').focus();
  await page.keyboard.press('n');
  await expect(page.locator('lx-choropleth-map [role="status"]')).toContainText('Selected ');
  await expect(page.getByRole('link', { name: /^View on Clar/ })).toHaveAttribute(
    'href',
    /[?&]place=\w+/,
  );
});

test('a computed view is embedded marked, and its link keeps the view', async ({ page }) => {
  await page.goto(`embed/map?${SCHOOLS}&values=km2`);
  await mapReady(page);
  // Either the view is offered (marked "computed") or the notice says why it is not, and the link then drops it.
  // Wait for one of the two before reading the link: the view settles after the map's first paint.
  const computed = page.locator('.computed');
  const notice = page.locator('.notice');
  await expect(computed.or(notice).first()).toBeVisible();
  const link = page.getByRole('link', { name: /^View on Clar/ });
  if (await computed.isVisible()) {
    await expect(computed).toContainText(/computed/i);
    await expect(link).toHaveAttribute('href', /[?&]values=km2(&|$)/);
  } else {
    await expect(notice).toContainText('values=km2');
    await expect(link).not.toHaveAttribute('href', /values=km2/);
  }
});
