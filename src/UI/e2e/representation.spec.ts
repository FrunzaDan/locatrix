import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { audit } from './axe';
import { expect, openPlaceTab, published, test } from './fixtures';

// The deputies and senators elected per county (ADR-0048, `representation/<CC>.json`): on a county page its own, on a UAT page its
// county's, each name linking to the chamber's page, with the chamber's credit and the date its pages were read.
// Expected values come from the built file; the tests skip themselves while the catalog lists none.

const DATA_DIR = join(__dirname, '..', 'dist', 'locatrix-web', 'browser', 'data');

interface RepresentationFile {
  readOn: string;
  credits?: { attribution: string; sources: { url: string; publisher: string }[] };
  legislatures: {
    id: string;
    chamber: string;
    constituencies: { name: string; placeId?: string; members: { name: string; url: string }[] }[];
  }[];
}

function representationPath(): string | null {
  const catalog = JSON.parse(readFileSync(join(DATA_DIR, 'catalog.json'), 'utf8')) as {
    countries: { representation?: string }[];
  };
  return catalog.countries[0]?.representation ?? null;
}

function representation(): RepresentationFile {
  return JSON.parse(
    readFileSync(join(DATA_DIR, representationPath()!), 'utf8'),
  ) as RepresentationFile;
}

const county = () => published.entity('nuts3', 'Cluj');
const municipality = () => {
  const countyId = county().id;
  return published
    .entities()
    .filter((e) => e.level === 'lau' && e.parentId === countyId)
    .sort((a, b) => a.name.localeCompare(b.name))[0];
};

/** Members of the county's constituency in a chamber's latest legislature, by name as the page sorts them. */
function latestMembers(chamber = 'deputies'): { name: string; url: string }[] {
  return members(representation().legislatures.find((l) => l.chamber === chamber)!.id, chamber);
}

/** Members of the county's constituency in one legislature of a chamber. */
function members(legislature: string, chamber: string): { name: string; url: string }[] {
  const constituency = representation()
    .legislatures.find((l) => l.chamber === chamber && l.id === legislature)
    ?.constituencies.find((c) => c.placeId === county().id);
  return [...(constituency?.members ?? [])].sort((a, b) => a.name.localeCompare(b.name, 'en'));
}

test.describe('deputies per county', () => {
  // Place pages with axe and keyboard walks: ~20 s alone, over 60 s under the full suite.
  test.slow();
  test.skip(
    () => representationPath() === null || !existsSync(join(DATA_DIR, representationPath()!)),
    'The built catalog lists no representation file (CountryInfo.representation): run the representation step.',
  );

  test('a county page lists its deputies by name with links, counters note and the chamber’s credit', async ({
    page,
  }) => {
    await page.goto(`places/${county().id}`);
    // The card is in the Around tab (2026-12-09); the other tests open the page on it.
    await openPlaceTab(page, 'around');
    const card = page.locator('lx-place-representation [data-testid="place-representation"]');
    await expect(
      card.getByRole('heading', {
        level: 2,
        name: `Deputies and senators elected in ${county().name}`,
      }),
    ).toBeVisible();

    const expected = latestMembers();
    const rows = card.getByTestId('chamber-deputies').locator('tbody').first().locator('tr');
    await expect(rows).toHaveCount(expected.length);
    const links = rows.locator('th a');
    await expect(links.first()).toHaveAttribute('href', expected[0].url);
    await expect(links.first()).toHaveAttribute('href', /^https:\/\/www\.cdep\.ro\//);
    await expect(card).toContainText('not a measure of quality');
    // No control sorts or ranks the members.
    await expect(card.locator('[aria-sort], th button')).toHaveCount(0);

    // The credit is visible, linked, and dated; the file carries it too.
    const file = representation();
    expect(file.credits?.attribution).toBe(
      'Source: Camera Deputaților, cdep.ro; Source: Senatul României, senat.ro',
    );
    const source = card.getByTestId('representation-source-deputies');
    await expect(source).toContainText('Source:');
    await expect(source.getByRole('link', { name: 'Camera Deputaților, cdep.ro' })).toHaveAttribute(
      'href',
      file.credits!.sources[0].url,
    );
    await expect(source).toContainText('pages read on');
    await expect(source).toContainText(file.readOn.slice(0, 4));

    // The whole place page is audited by place-page.spec.ts (light); dark-mode.spec.ts audits each kind of part in dark.
    await audit(page, page.locator('lx-place-representation'));
  });

  test('keyboard: Tab reaches the members’ links and Enter opens the earlier legislatures', async ({
    page,
  }) => {
    await page.goto(`places/${county().id}?tab=around`);
    const card = page.locator('lx-place-representation [data-testid="place-representation"]');
    const first = card.locator('tbody th a').first();
    await first.focus();
    await expect(first).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(card.locator('tbody th a').nth(1)).toBeFocused();

    const earlier = card.getByTestId('chamber-deputies').locator('details.earlier');
    await expect(earlier).not.toHaveAttribute('open', '');
    await earlier.locator('summary').focus();
    await page.keyboard.press('Enter');
    await expect(earlier).toHaveAttribute('open', '');
    await expect(earlier.locator('h4').first()).toBeVisible();
    // The whole place page is audited by place-page.spec.ts (light); dark-mode.spec.ts audits each kind of part in dark.
    await audit(page, page.locator('lx-place-representation'));
  });

  test('a municipality page shows its county’s deputies, headed as the county’s', async ({
    page,
  }) => {
    await page.goto(`places/${municipality().id}?tab=around`);
    const card = page.locator('lx-place-representation [data-testid="place-representation"]');
    await expect(
      card.getByRole('heading', {
        level: 2,
        name: `Deputies and senators elected in ${county().name}`,
      }),
    ).toBeVisible();
    await expect(card).toContainText('these are the deputies and senators of its county');
    await expect(
      card.getByTestId('chamber-deputies').locator('tbody').first().locator('tr'),
    ).toHaveCount(latestMembers().length);
    await expect(card.getByTestId('representation-source-deputies')).toContainText(
      'Camera Deputaților',
    );
    await expect(card.getByTestId('representation-source-senate')).toContainText(
      'Senatul României',
    );
    // The whole place page is audited by place-page.spec.ts (light); dark-mode.spec.ts audits each kind of part in dark.
    await audit(page, page.locator('lx-place-representation'));
  });

  test('a county page lists its senators in a second group, with the Senate’s credit', async ({
    page,
  }) => {
    await page.goto(`places/${county().id}?tab=around`);
    const card = page.locator('lx-place-representation [data-testid="place-representation"]');
    const senate = card.getByTestId('chamber-senate');
    await expect(senate.getByRole('heading', { level: 3, name: 'Senators' })).toBeVisible();
    await expect(card.getByRole('heading', { level: 3, name: 'Deputies' })).toBeVisible();

    const expected = latestMembers('senate');
    const rows = senate.locator('tbody').first().locator('tr');
    await expect(rows).toHaveCount(expected.length);
    await expect(rows.locator('th a').first()).toHaveAttribute(
      'href',
      /^https:\/\/www\.senat\.ro\/FisaSenator\.aspx\?ParlamentarID=/,
    );
    // Cluj, legislature 2024, checked by hand against senat.ro (2026-12-05): four senators.
    expect(expected.map((m) => m.name)).toEqual(
      [
        'ABRUDEAN Mircea',
        'RUS Vasile-Ciprian',
        'TASNADI Istvan-Szilard',
        'ȘIPOȘ Eugen-Cristian',
      ].sort((a, b) => a.localeCompare(b, 'en')),
    );
    const source = card.getByTestId('representation-source-senate');
    await expect(source.getByRole('link', { name: 'Senatul României, senat.ro' })).toBeVisible();
    // Neither a birth date nor an age is on the page.
    await expect(card).not.toContainText(/\d+ (de )?ani|\bn\. |Data nasterii/);
    // The whole place page is audited by place-page.spec.ts (light); dark-mode.spec.ts audits each kind of part in dark.
    await audit(page, page.locator('lx-place-representation'));
  });

  test('the senators of an earlier legislature open under the Senate, from the site’s form posts', async ({
    page,
  }) => {
    test.skip(
      members('2020', 'senate').length === 0,
      'The built file has no Senate 2020: run the representation step.',
    );
    await page.goto(`places/${county().id}?tab=around`);
    const senate = page.getByTestId('chamber-senate');
    const earlier = senate.locator('details.earlier');
    await earlier.locator('summary').focus();
    await page.keyboard.press('Enter');
    await expect(earlier).toHaveAttribute('open', '');

    const heading = senate.getByTestId('legislature-senate-2020');
    await expect(heading).toHaveText('Legislature 2020–2024');
    const expected = members('2020', 'senate');
    const rows = heading.locator('xpath=following-sibling::div[1]').locator('tbody tr');
    await expect(rows).toHaveCount(expected.length);
    await expect(rows.locator('th a').first()).toHaveAttribute('href', expected[0].url);
    // Cluj, legislature 2020, checked by hand against senat.ro (2026-12-05): every senator listed in a session.
    expect(expected.map((m) => m.name)).toEqual(
      [
        'BORDEI Cristian',
        'CIORTEA Răzvan-Iulian',
        'DÎNCU Vasile',
        'LÁSZLÓ Attila',
        'OROS Nechita-Adrian',
      ].sort((a, b) => a.localeCompare(b, 'en')),
    );
    await expect(senate).not.toContainText(/\d+ (de )?ani|\bn\. |Data nasterii/);
    // The whole place page is audited by place-page.spec.ts (light); dark-mode.spec.ts audits each kind of part in dark.
    await audit(page, page.locator('lx-place-representation'));
  });
});
