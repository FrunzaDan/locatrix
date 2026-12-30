import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { audit } from './axe';
import { expect, openPlaceTab, published, test } from './fixtures';

// The deputies and senators elected per county (ADR-0048, `representation/<CC>.json`): on a county page its own, each
// name linking to the chamber's page, with the chamber's credit and the date its pages were read.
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

  test('a county page lists its deputies and senators with links and credits, and those of an earlier legislature', async ({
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
    // Keyboard: Tab goes from one member's link to the next.
    await links.first().focus();
    await expect(links.first()).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(links.nth(1)).toBeFocused();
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

    // The senators in a group of their own, with the Senate's credit.
    const senate = card.getByTestId('chamber-senate');
    await expect(senate.getByRole('heading', { level: 3, name: 'Senators' })).toBeVisible();
    const senators = senate.locator('tbody').first().locator('tr');
    await expect(senators).toHaveCount(latestMembers('senate').length);
    await expect(senators.locator('th a').first()).toHaveAttribute(
      'href',
      /^https:\/\/www\.senat\.ro\/FisaSenator\.aspx\?ParlamentarID=/,
    );
    await expect(
      card
        .getByTestId('representation-source-senate')
        .getByRole('link', { name: 'Senatul României, senat.ro' }),
    ).toBeVisible();

    // An earlier legislature opens under them.
    const past = members('2020', 'senate');
    expect(past.length, 'the built file has the Senate of 2020').toBeGreaterThan(0);
    const earlier = senate.locator('details.earlier');
    await earlier.locator('summary').focus();
    await page.keyboard.press('Enter');
    await expect(earlier).toHaveAttribute('open', '');
    const heading = senate.getByTestId('legislature-senate-2020');
    await expect(heading).toHaveText('Legislature 2020–2024');
    const were = heading.locator('xpath=following-sibling::div[1]').locator('tbody tr');
    await expect(were).toHaveCount(past.length);
    await expect(were.locator('th a').first()).toHaveAttribute('href', past[0].url);

    // Neither a birth date nor an age is on the page.
    await expect(card).not.toContainText(/\d+ (de )?ani|\bn\. |Data nasterii/);

    // The whole place page is audited by place-page.spec.ts (light); dark-mode.spec.ts audits each kind of part in dark.
    await audit(page, page.locator('lx-place-representation'));
  });
});
