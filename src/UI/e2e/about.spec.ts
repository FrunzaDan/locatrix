import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { audit } from './axe';
import { expect, formatted, published, test } from './fixtures';

// The About and methodology page (roadmap D9): every count comes from the published catalog, never typed in.

/** Datasets the app lists (CatalogStore drops failed ones). */
const listed = () => published.catalog().datasets.filter((d) => d.status !== 'failed');

/** Distinct flag codes over the listed datasets. */
const flagCodes = () => new Set(listed().flatMap((d) => (d.flags ?? []).map((f) => f.code)));

/** A catalog text in the build's language: the language's core texts file (ADR-0029, ADR-0044), else the English. */
function catalogText(text: string, language: 'en' | 'ro'): string {
  if (language === 'en') {
    return text;
  }
  const texts = JSON.parse(
    readFileSync(
      join(
        __dirname,
        '..',
        'dist',
        'locatrix-web',
        'browser',
        'data',
        'catalog-texts',
        `${language}.json`,
      ),
      'utf8',
    ),
  ) as { texts: Record<string, string> };
  return texts.texts[text] ?? text;
}

async function checkCounts(page: Page, language: 'en' | 'ro'): Promise<void> {
  const locale = language === 'en' ? 'en-GB' : 'ro';
  const sources = published.catalog().sources;
  const sourceRows = page.locator('section[aria-labelledby="about-sources"] table tbody tr');
  await expect(sourceRows).toHaveCount(sources.length);
  await expect(page.locator('[data-fact="sources"]')).toHaveText(
    sources.length.toLocaleString(locale),
  );
  await expect(page.locator('section[aria-labelledby="about-flags"] table tbody tr')).toHaveCount(
    flagCodes().size,
  );
  // Every source's attribution is quoted in its row.
  for (const s of sources) {
    await expect(
      sourceRows.filter({ hasText: catalogText(s.attribution, language) }).first(),
    ).toBeVisible();
  }
}

test('the English about page lists every source and flag of the catalog and passes axe', async ({
  page,
}) => {
  await page.goto('about');
  await expect(page.locator('h1')).toHaveText('About Clar');
  await expect(page).toHaveTitle('About and methodology · Clar');
  await checkCounts(page, 'en');
  // The directions table, once opened, has one row per indicator with a direction.
  const directed = listed().flatMap((d) => d.indicators.filter((i) => i.direction));
  const directions = page.locator('section[aria-labelledby="about-directions"]');
  await directions.locator('summary').click();
  await expect(directions.locator('tbody tr')).toHaveCount(directed.length);
  await expect(directions.locator('summary')).toContainText(formatted(directed.length, 0));
  await audit(page);
});
