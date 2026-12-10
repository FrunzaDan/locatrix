import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, mapReady, published, test } from './fixtures';

// Smoke (ADR-0072): every page of the route table opens on the published data with its heading and no logged error
// (the fixture fails on any). The routes are read from app.routes.ts, so a new page is covered without an edit; a
// route with an id opens the first published dataset and county. Tagged @smoke: it runs in every tier.

const routes = [
  ...readFileSync(join(__dirname, '..', 'src', 'app', 'app.routes.ts'), 'utf8').matchAll(
    /path:\s*'([^'*]+)'/g,
  ),
].map((m) => m[1]);

function address(route: string): string {
  if (route === 'datasets/:id') {
    return `datasets/${published.catalog().datasets.find((d) => d.status !== 'failed')!.id}`;
  }
  if (route === 'places/:id') {
    return `places/${published.entities().find((e) => e.level === 'nuts3')!.id}`;
  }
  if (route === 'categories/:id') {
    return `categories/${published.catalog().categories![0].id}`;
  }
  if (route === 'embed/chart') {
    return embedChartAddress();
  }
  if (route.includes(':')) {
    throw new Error(`smoke.spec.ts does not know how to open ${route}: add it to address()`);
  }
  return route;
}

/** `/embed/chart` for the first county and the first series of its place file with at least three values. */
function embedChartAddress(): string {
  const county = published.entities().find((e) => e.level === 'nuts3')!;
  const places = join(__dirname, '..', 'public', 'data', 'places');
  const file = readdirSync(places)
    .map((country) => join(places, country, 'nuts3', `${county.id}.json`))
    .find((f) => existsSync(f));
  if (!file) {
    return 'embed/chart';
  }
  const place = JSON.parse(readFileSync(file, 'utf8')) as {
    datasets: { id: string; indicators: { id: string; values: (number | string | null)[] }[] }[];
  };
  for (const d of place.datasets) {
    const i = d.indicators.find((x) => x.values.filter((v) => typeof v === 'number').length >= 3);
    if (i) {
      return `embed/chart?place=${county.id}&dataset=${d.id}&indicator=${i.id}`;
    }
  }
  return 'embed/chart';
}

test('the route table has the pages', () => {
  expect(routes.length).toBeGreaterThanOrEqual(8);
});

for (const route of routes) {
  test(`${route} opens with its heading`, { tag: '@smoke' }, async ({ page }) => {
    await page.goto(address(route));
    await expect(page).toHaveTitle(/Locatrix/);
    await expect(page.locator('h1').first()).not.toBeEmpty();
    if (route === 'gods-eye' || route === 'explore' || route === 'embed/map') {
      await mapReady(page);
    }
  });
}
