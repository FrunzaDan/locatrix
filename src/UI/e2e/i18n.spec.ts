import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { audit } from './axe';
import { expect, mapReady, published, test } from './fixtures';

// The Romanian build (ADR-0026): its own folder /ro/, translated texts, Romanian number and date formats, the
// language switch and the root page that adds a language to `/` and to old links. Texts come from the translation
// file and values from the published data, never typed in.

/** A Romanian translation from src/locale/core.ro.xlf, its placeholders filled from `values` by name. */
function ro(id: string, values: Record<string, string> = {}): string {
  const file = readFileSync(join(__dirname, '..', 'src', 'locale', 'core.ro.xlf'), 'utf8');
  const unit = new RegExp(
    `<unit id="${id.replace(/\./g, '\\.')}">[\\s\\S]*?<target>(.*?)</target>`,
  );
  const target = unit.exec(file)?.[1];
  if (target === undefined) {
    throw new Error(`No Romanian translation for ${id} in core.ro.xlf`);
  }
  return target
    .replace(/<ph [^>]*equiv="([^"]+)"[^>]*\/>/g, (_, name: string) => values[name] ?? '')
    .replace(/&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&');
}

/**
 * The root page replaces itself with the language's address before it finishes loading, so a `goto` to it waits only
 * for the response and the URL is checked afterwards.
 */
const COMMIT = { waitUntil: 'commit' } as const;

/** A number as the Romanian build shows it (utils/format.ts with the `ro` locale). */
function roNumber(value: number, decimals: number): string {
  return value.toLocaleString('ro', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

test(
  'serves the Romanian build under /ro/ with Romanian texts and numbers',
  { tag: '@smoke' },
  async ({ page }) => {
    await page.goto('/ro/dashboard');
    await expect(page.locator('html')).toHaveAttribute('lang', 'ro');
    await expect(
      page.getByRole('link', { name: ro('core.nav.datasets'), exact: true }),
    ).toBeVisible();
    await expect(page).toHaveTitle(ro('core.title.dashboard'));
    // Thousands grouped with a dot: the municipality count of the coverage card.
    const municipalities = roNumber(published.count('lau'), 0);
    expect(municipalities).toContain('.');
    await expect(page.locator('lx-kpi-card').filter({ hasText: municipalities })).toHaveCount(1);
    // The build date in the sidebar: day, Romanian month abbreviation, year.
    const built = new Date(
      JSON.parse(
        readFileSync(
          join(__dirname, '..', 'dist', 'locatrix-web', 'browser', 'data', 'catalog.json'),
          'utf8',
        ),
      ).generatedAt,
    ).toLocaleDateString('ro', { day: '2-digit', month: 'short', year: 'numeric' });
    await expect(page.locator('aside .footer')).toContainText(built);
  },
);

test('shows decimal commas and translated verdicts on the Romanian map', async ({ page }) => {
  const dataset = published.dataset('ro-registered-unemployment');
  const country = published.entities().find((e) => e.level === 'country');
  const rows = published
    .rows(dataset.id)
    .filter((r) => r[0] === 'unemployment_rate' && r[1] === country?.id);
  const latest = rows
    .map((r) => r[2])
    .sort()
    .at(-1);
  const national = rows.find((r) => r[2] === latest)?.[3];
  if (!country || national === undefined) {
    throw new Error('The published data has no national unemployment rate');
  }
  await page.goto(`/ro/explore?dataset=${dataset.id}&indicator=unemployment_rate`);
  await mapReady(page);
  const legend = page.locator('lx-map-legend');
  await expect(legend).toContainText(roNumber(national, 2));
  // The country by its Romanian name, as the catalog's texts give it.
  const reference = published.texts('ro')[country.name] ?? country.name;
  await expect(legend).toContainText(ro('core.colorScale.better', { reference }));
  await expect(legend).toContainText(ro('core.colorScale.worse', { reference }));
  await audit(page);
});

test('the language switch keeps the page and its query and remembers the choice', async ({
  page,
}) => {
  const query = '?dataset=ro-registered-unemployment&indicator=unemployment_rate&level=nuts3';
  await page.goto(`/ro/explore${query}`);
  await mapReady(page);
  const english = page.getByRole('link', { name: 'English' });
  await expect(english).toHaveAttribute('lang', 'en');
  await expect(english).toHaveAttribute('hreflang', 'en');
  await english.focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/en\/explore\?/);
  const url = new URL(page.url());
  for (const [key, value] of new URLSearchParams(query)) {
    expect(url.searchParams.get(key), key).toBe(value);
  }
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  expect(await page.evaluate(() => localStorage.getItem('lx-language'))).toBe('en');

  // Back to Romanian; `/` now opens the language chosen last.
  await page.getByRole('link', { name: 'Română' }).click();
  await expect(page).toHaveURL(/\/ro\/explore\?/);
  await page.goto('/', COMMIT);
  await expect(page).toHaveURL(/\/ro\/dashboard$/);
});

test('old links without a language open the same view in the chosen language, else in Romanian', async ({
  page,
}) => {
  const county = published.entities().find((e) => e.level === 'nuts3');
  await page.goto(`/gods-eye?place=${county!.id}`, COMMIT);
  await expect(page).toHaveURL(new RegExp(`/ro/gods-eye\\?.*place=${county!.id}`));
  await page.evaluate(() => localStorage.setItem('lx-language', 'en'));
  await page.goto('/explore?level=lau', COMMIT);
  await expect(page).toHaveURL(/\/en\/explore\?.*level=lau/);
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
});

test.describe('with an English browser', () => {
  test.use({ locale: 'en-US' });

  test('`/` opens the Romanian build by default', async ({ page }) => {
    await page.goto('/', COMMIT);
    await expect(page).toHaveURL(/\/ro\/dashboard$/);
    await audit(page);
  });
});
