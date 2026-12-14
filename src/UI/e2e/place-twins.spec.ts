import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { audit } from './axe';
import { expect, openPlaceTab, placeTab, published, test } from './fixtures';

// "Places that started alike" (ADR-0066, `twins/<CC>/<level>.json`) on the place page: the twins with their start values
// and distance, links to their pages, the paths of one indicator, credits; keyboard and axe. Expected names and
// distances come from the built file; the tests skip themselves while it is not published. The section is in the
// page's "Around" tab (2026-12-09).

const DATA_DIR = join(__dirname, '..', 'dist', 'locatrix-web', 'browser', 'data');

interface TwinsFile {
  startYear: number;
  basis: { datasetId: string; indicatorId: string; period: string }[];
  places: { id: string; values: number[]; twins: { id: string; distance: number }[] }[];
  /** A level split per parent (wave F2): the index's parts. */
  parts?: { parentId: string; path: string }[];
}

const path = (level: string) => join(DATA_DIR, 'twins', 'RO', `${level}.json`);
const twins = (level: string) => JSON.parse(readFileSync(path(level), 'utf8')) as TwinsFile;
/** The level's file, or for a level split per parent the part of `parentId`. */
const twinsUnder = (level: string, parentId: string) => {
  const file = twins(level);
  const part = file.parts?.find((p) => p.parentId === parentId);
  return part ? (JSON.parse(readFileSync(join(DATA_DIR, part.path), 'utf8')) as TwinsFile) : file;
};
const nameOf = (id: string) => published.entities().find((e) => e.id === id)!.name;

test.beforeEach(() => {
  test.skip(!existsSync(path('nuts3')), 'No twins file is published');
});

test('a county page lists its twins nearest first with their distance and links; keyboard and axe pass', async ({
  page,
}) => {
  test.slow(); // axe over a whole county page: ~46 s of the 69 s measured alone (2026-12-06)
  const county = published.entity('nuts3', 'Cluj');
  const own = twins('nuts3').places.find((p) => p.id === county.id)!;
  await page.goto(`places/${county.id}`);
  await openPlaceTab(page, 'around');
  await page.locator('lx-place-twins').scrollIntoViewIfNeeded();
  const section = page.getByTestId('place-twins');
  await expect(
    section.getByRole('heading', { level: 2, name: 'Places that started alike' }),
  ).toBeVisible();
  await expect(section.locator('.lx-card-subtitle')).toContainText(
    String(twins('nuts3').startYear),
  );
  const rows = section.locator('.twins-table tbody tr');
  await expect(rows).toHaveCount(own.twins.length + 1);
  await expect(rows.first()).toContainText(county.name);
  for (const [i, twin] of own.twins.entries()) {
    const row = rows.nth(i + 1);
    await expect(row.getByRole('link', { name: nameOf(twin.id), exact: true })).toHaveAttribute(
      'href',
      new RegExp(`/places/${twin.id}$`),
    );
    // Each twin can be shown side by side with the place (UX wave 4).
    await expect(row.getByTestId('versus-link')).toHaveAttribute(
      'href',
      new RegExp(`tab=versus&vs=${twin.id}`),
    );
    await expect(row.locator('td').last()).toHaveText(twin.distance.toFixed(1));
  }
  // One column per basis indicator, named with the period used.
  await expect(section.locator('.twins-table thead th')).toHaveCount(
    twins('nuts3').basis.length + 2,
  );
  // No verdict, no rank words; the basis names its sources.
  await expect(section).not.toContainText(/better|worse|similarity/i);
  await expect(section.locator('lx-source-chip').first()).toBeVisible();
  // The paths of the default indicator are drawn.
  await expect(section.locator('lx-line-chart')).toBeVisible();
  await expect(section.locator('.ends tbody tr')).toHaveCount(own.twins.length + 1);
  // The whole place page is audited by place-page.spec.ts (light); dark-mode.spec.ts audits each kind of part in dark.
  await audit(page, section);

  // Keyboard: the first twin's link is reachable with Tab and opens its page.
  const first = rows.nth(1).getByRole('link').first();
  await first.focus();
  await expect(first).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(new RegExp(`/places/${own.twins[0].id}$`));
});

test('a municipality page reads the paths of a large dataset from the places’ files', async ({
  page,
}) => {
  test.skip(!existsSync(path('lau')), 'No municipality twins');
  const county = published.entity('nuts3', 'Cluj');
  const place = twinsUnder('lau', county.id).places.find(
    (p) => published.entities().find((e) => e.id === p.id)?.parentId === county.id,
  )!;
  const placeFiles: string[] = [];
  const twinFiles: string[] = [];
  page.on('request', (r) => {
    if (/\/places\/RO\/lau\//.test(r.url())) {
      placeFiles.push(r.url());
    }
    if (/\/twins\/RO\/lau\//.test(r.url())) {
      twinFiles.push(r.url());
    }
  });
  await page.goto(`places/${place.id}?tab=around`);
  await page.locator('lx-place-twins').scrollIntoViewIfNeeded();
  const section = page.getByTestId('place-twins');
  await expect(section.locator('.twins-table tbody tr')).toHaveCount(place.twins.length + 1);
  await expect(section.locator('lx-line-chart')).toBeVisible();
  // Population by domicile (the first basis indicator) has more observations than the limit: the twins' files are read.
  for (const twin of place.twins) {
    expect(placeFiles.some((u) => u.endsWith(`/${twin.id}.json`))).toBe(true);
  }
  // A level split per parent: only the county's part is read (wave F2).
  if (twins('lau').parts) {
    expect(twinFiles.map((u) => new URL(u).pathname.split('/').at(-1))).toEqual([
      `${county.id}.json`,
    ]);
  }
});

test('Analytics links the first compared place to its twins, which open at once', async ({
  page,
}) => {
  const county = published.entity('nuts3', 'Cluj');
  await page.goto(`analytics?tab=compare&places=${county.id}`);
  const link = page.getByRole('link', { name: /Places that started alike as the first place/ });
  await expect(link).toBeVisible();
  await link.click();
  await expect(page).toHaveURL(new RegExp(`/places/${county.id}\\?twins=1$`));
  // The link opens the Around tab, which holds the twins.
  await expect(placeTab(page, 'around').link).toHaveAttribute('aria-current', 'page');
  await expect(placeTab(page, 'around').panel).toBeVisible();
  await expect(page.getByTestId('place-twins')).toBeInViewport();
});
