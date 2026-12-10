import { readFileSync } from 'node:fs';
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
  if (route.includes(':')) {
    throw new Error(`smoke.spec.ts does not know how to open ${route}: add it to address()`);
  }
  return route;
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
