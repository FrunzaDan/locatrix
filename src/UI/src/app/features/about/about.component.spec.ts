import { Clipboard } from '@angular/cdk/clipboard';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Catalog, DatasetInfo, Licence } from '../../interfaces/catalog';
import {
  provideFakeData,
  testCatalog,
  testDataset,
  testDetails,
  testOverlay,
} from '../../testing/fake-data-source';
import { PERCENT_CHANGE_FORMULA } from '../../shared/analytics/computed-values';
import { NO_DATA, RATING } from '../../core/theme/palette';
import { AboutComponent } from './about.component';

const ODBL: Licence = {
  id: 'odbl',
  name: 'Open Database License',
  url: 'https://opendatacommons.org/licenses/odbl/1-0/',
  commercialUse: 'allowed',
};

const base = testDataset();
const PRIVACY_NOTE = 'Privacy: a value computed from fewer than 10 candidates is withheld.';

/** The fake country's catalog with what the page lists: flags, a ratio, directions, a privacy note, an own licence. */
function aboutCatalog(): Catalog {
  const rates: DatasetInfo = testDataset({
    id: 'xx-rates',
    title: 'Exam results',
    indicators: [
      {
        ...base.indicators[0],
        id: 'pass_rate',
        name: 'Pass rate',
        aggregation: 'none',
        direction: 'higher-is-better',
        derivedLevels: ['nuts3'],
      },
      {
        ...base.indicators[0],
        id: 'shops_per_10k',
        name: 'Shops per 10,000',
        aggregation: 'none',
        formula: 'shops ÷ population × 10,000',
      },
    ],
    flags: [
      { code: 'p', label: 'provisional', count: 4 },
      { code: 'b', label: 'break in time series', count: 1, seriesBreak: true },
      { code: 'none', label: 'none mapped', count: 2, coverageGap: true },
    ],
    licence: ODBL,
  });
  const population = testDataset({
    indicators: [{ ...base.indicators[0], derivedLevels: ['country'] }],
  });
  const catalog = testCatalog([population, rates]);
  return {
    ...catalog,
    sources: [
      ...catalog.sources,
      {
        id: 'boundaries',
        name: 'Boundary office',
        publisher: 'Mapping agency',
        url: 'https://example.org/boundaries',
        licence: {
          id: 'own',
          name: 'Own terms',
          url: 'https://example.org/terms',
          commercialUse: 'unconfirmed',
        },
        attribution: '© Mapping agency',
      },
    ],
    overlays: [testOverlay({ licence: ODBL })],
  };
}

async function render(catalog: Catalog | null = aboutCatalog()): Promise<HTMLElement> {
  // The rates' notes are in the details (ADR-0044).
  const details = catalog
    ? testDetails(catalog, { 'xx-rates': [PRIVACY_NOTE, 'Places matched by name.'] })
    : null;
  await TestBed.configureTestingModule({
    imports: [AboutComponent],
    providers: [provideRouter([]), ...provideFakeData(catalog, details)],
  }).compileComponents();
  const fixture = TestBed.createComponent(AboutComponent);
  await fixture.whenStable();
  return fixture.nativeElement as HTMLElement;
}

const text = (el: Element | null | undefined) => el?.textContent?.replace(/\s+/g, ' ').trim() ?? '';

function section(el: HTMLElement, headingId: string): HTMLElement {
  return el.querySelector<HTMLElement>(`section[aria-labelledby="${headingId}"]`)!;
}

describe('AboutComponent', () => {
  it('says what the app is with the catalog country and counts, headings in order', async () => {
    const el = await render();
    expect(text(el.querySelector('h1'))).toBe('About Clar');
    const what = section(el, 'about-what');
    expect(text(what)).toContain('public data about Testland');
    expect(text(what.querySelector('[data-fact="sources"]'))).toBe('2');
    const levels = [...el.querySelectorAll('h1, h2, h3, h4')].map((h) => Number(h.tagName[1]));
    levels.forEach((level, i) => expect(level - (levels[i - 1] ?? 0)).toBeLessThanOrEqual(1));
    expect(el.querySelectorAll('section h2').length).toBe(9);
  });

  it('gives a snippet that frames the embedded map from the current base href', async () => {
    const el = await render();
    const embed = section(el, 'about-embed');
    const code = text(embed.querySelector('pre'));
    expect(code).toContain(`src="${new URL('embed/map', document.baseURI).href}"`);
    expect(code).toContain('title="Map from Clar"');
    expect(embed.querySelector('button')).not.toBeNull();
  });

  it('lists computed levels with the catalog level names, and the formulas of computed indicators', async () => {
    const el = await render();
    const how = section(el, 'about-how');
    const rows = [...how.querySelectorAll('table')[0].querySelectorAll('tbody tr')].map((r) =>
      [...r.children].map(text),
    );
    expect(rows).toEqual([
      ['Country', '1', '0'],
      ['Region', '0', '1'],
    ]);
    const formulas = how.querySelector('details')!;
    expect(text(formulas.querySelector('summary'))).toBe('Show the formula of 1 indicator');
    expect([...formulas.querySelector('tbody tr')!.children].map(text)).toEqual([
      'Exam results',
      'Shops per 10,000',
      'shops ÷ population × 10,000',
    ]);
    expect(text(how)).toContain(PERCENT_CHANGE_FORMULA);
    expect(text(how)).toContain('(computed)');
    expect(text(how.querySelector('.statuses'))).toContain('Published 3');
  });

  it('shows the colour scales from the palette with words, not colour alone', async () => {
    const el = await render();
    const colours = section(el, 'about-colours');
    const scales = colours.querySelectorAll('.scale');
    expect(scales.length).toBe(2);
    expect(scales[0].querySelectorAll('.swatch').length).toBe(RATING.length);
    expect([...scales[0].querySelectorAll('.scale-words span')].map(text)).toEqual([
      'Worse',
      'About the same',
      'Better',
    ]);
    expect([...scales[1].querySelectorAll('.scale-words span')].map(text)).toEqual([
      'Lower',
      'Same',
      'Higher',
    ]);
    expect(scales[0].querySelector('.swatches')!.getAttribute('aria-hidden')).toBe('true');
    const grey = colours.querySelector<HTMLElement>('.no-data .swatch')!;
    expect(grey.style.background).not.toBe('');
    expect(NO_DATA).toMatch(/^#/);
    expect(text(colours)).toContain('value of Testland as a whole');
  });

  it('tables every flag with its kind and datasets, coverage gaps and breaks first', async () => {
    const el = await render();
    const table = section(el, 'about-flags').querySelector('table')!;
    expect(text(table.querySelector('caption'))).toBe('Flags in the published datasets');
    const rows = [...table.querySelectorAll('tbody tr')].map((r) => [...r.children].map(text));
    expect(rows).toEqual([
      ['none', 'none mapped', 'Coverage gap', '2', 'Exam results'],
      ['b', 'break in time series', 'Break in series', '1', 'Exam results'],
      ['p', 'provisional', 'Status', '4', 'Exam results'],
    ]);
    expect(table.querySelector('a')!.getAttribute('href')).toBe('/datasets/xx-rates');
  });

  it('quotes the notes that state withheld values and nothing else', async () => {
    const el = await render();
    const privacy = section(el, 'about-privacy');
    expect([...privacy.querySelectorAll('blockquote')].map(text)).toEqual([PRIVACY_NOTE]);
    expect(text(privacy.querySelector('li a'))).toBe('Exam results');
  });

  it('lists indicators with a direction grouped by dataset, in words', async () => {
    const el = await render();
    const directions = section(el, 'about-directions');
    expect(text(directions.querySelector('summary'))).toBe('Show 1 indicator');
    const row = directions.querySelector('tbody tr')!;
    expect(row.querySelector('th')!.getAttribute('scope')).toBe('rowgroup');
    expect([...row.children].map(text)).toEqual(['Exam results', 'Pass rate', 'Higher is better']);
  });

  it('lists every source with licence and attribution, and own licences', async () => {
    const el = await render();
    const sources = section(el, 'about-sources');
    const rows = [...sources.querySelectorAll('table tbody tr')];
    expect(rows.length).toBe(2);
    expect([...rows[0].children].map(text)).toEqual([
      'Test statistics (opens in a new tab)',
      'Test office',
      'CC BY 4.0 (opens in a new tab)',
      '“Source: Test office”',
      'Population by regionExam resultsWeather stations',
      '2',
      '1',
    ]);
    expect(text(sources)).not.toMatch(/commercial/i);
    expect(text(rows[1].children[5])).toBe('0');
    // Each source's row is the target of `/about#source-<id>` and links the datasets that use it.
    expect(rows[0].id.startsWith('source-')).toBe(true);
    expect(rows[0].querySelector('a[href="/datasets/xx-population"]')).not.toBeNull();
    const own = sources.querySelector('.own-licence')!;
    expect(text(own)).toContain('Open Database License');
    expect(text(own)).toContain('Exam results');
    expect(text(own)).toContain('Weather stations');
  });

  it('ends with the data disclaimer, without a link to itself', async () => {
    const el = await render();
    const disclaimer = section(el, 'about-disclaimer').querySelector('lx-data-disclaimer')!;
    expect(text(disclaimer)).toContain('not affiliated');
    expect(disclaimer.querySelector('a')).toBeNull();
  });

  it('shows whether the embed code was copied', async () => {
    const el = await render();
    vi.spyOn(TestBed.inject(Clipboard), 'copy').mockReturnValue(false);
    const button = section(el, 'about-embed').querySelector('button')!;
    button.click();
    TestBed.tick();
    const said = section(el, 'about-embed').querySelector('[role="status"]')!;
    expect(text(said)).toContain('Select it and copy it by hand');
    expect(said.classList.contains('lx-visually-hidden')).toBe(false);
  });

  it('says when the catalog cannot be loaded', async () => {
    const el = await render(null);
    expect(text(el)).toContain('could not be loaded');
    expect(el.querySelector('section')).toBeNull();
  });

  it('says so when the catalog has no flags, privacy notes or directions', async () => {
    const el = await render(testCatalog());
    expect(text(section(el, 'about-flags'))).toContain('No published dataset has flags.');
    expect(text(section(el, 'about-privacy'))).toContain('No dataset');
    expect(text(section(el, 'about-directions'))).toContain('No indicator has a direction.');
    expect(section(el, 'about-sources').querySelector('.own-licence')).toBeNull();
  });
});
