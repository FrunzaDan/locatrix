import { FlaggedDataSource } from '../../testing/flagged-data';
import { openGodsEye, TwoLevelDataSource } from '../../testing/gods-eye-page';

// God's Eye bivariate map (GodsEyeBivariate) and the source flags of its values.

describe("God's Eye bivariate mode", () => {
  it('maps two indicators on a 3 × 3 grid with both value ranges in the legend', async () => {
    const { el, router } = await openGodsEye(
      '/gods-eye?layer=xx-population/population&compare=xx-ratio/population',
      new TwoLevelDataSource(),
    );
    const legend = el.querySelector<HTMLElement>('.layers lx-bivariate-legend')!;
    expect(legend.querySelectorAll('.cell').length).toBe(9);
    expect(legend.textContent).toContain('Population (2024), people');
    expect(legend.textContent).toContain('over the 2 places that have both values');
    expect(el.querySelector('.layers lx-map-legend')).toBeNull();
    expect(router.parseUrl(router.url).queryParamMap.get('compare')).toBe('xx-ratio/population');
  });

  it('says when the second indicator has no values at the level shown', async () => {
    const { el } = await openGodsEye(
      '/gods-eye?layer=xx-population/population&compare=xx-gdp/population&view=0.5,0.5,9',
      new TwoLevelDataSource(),
    );
    expect(el.querySelector('.layers')?.textContent).toContain(
      'Population has no values by municipality; the map shows the first indicator only.',
    );
    expect(el.querySelector('.layers lx-bivariate-legend')).toBeNull();
  });
});

describe("God's Eye source flags", () => {
  it('says a value is provisional in the dossier, with the country value’s flag and a legend', async () => {
    const { el } = await openGodsEye('/gods-eye?place=XX1', new FlaggedDataSource());
    const dossier = el.querySelector<HTMLElement>('[aria-label="Place details"]')!;
    const row = dossier.querySelector('li')!;
    expect(row.querySelector('.value lx-value-flag')?.textContent).toContain('provisional');
    expect(row.querySelector('.row-meta lx-value-flag')?.textContent).toContain('estimated');
    expect(dossier.querySelector('.flag-legend')?.textContent).toContain(
      'Flags set by the source: e = estimated; p = provisional.',
    );
  });

  it('gives the map the flag of each place’s value for its hover text', async () => {
    const { map } = await openGodsEye(
      '/gods-eye?layer=xx-population/population',
      new FlaggedDataSource(),
    );
    const flagOf = map().flagOf()!;
    expect(flagOf('XX1')).toBe('provisional');
    expect(flagOf('XX2')).toBe('flag “x”');
    expect(map().describePlace()).toBeNull();
  });

  it('lists both indicators of a bivariate map in its table, with their flags and what each colour means', async () => {
    const { el } = await openGodsEye(
      '/gods-eye?layer=xx-population/population&compare=xx-households/population&table=1',
      new FlaggedDataSource(),
    );
    const table = el.querySelector<HTMLElement>('[aria-labelledby="gods-eye-table-title"]')!;
    const headers = [...table.querySelectorAll('th')].map((th) => th.textContent?.trim());
    expect(headers).toEqual([
      'Rank (1 = highest)',
      'Name',
      'Population (2024)',
      'Population (2024)',
      'Map colour (thirds: Population / Population)',
    ]); // no better/worse column: the colours show thirds, not a comparison
    const north = [...table.querySelectorAll('tr')].find((tr) =>
      tr.textContent?.includes('North'),
    )!;
    const flags = [...north.querySelectorAll('lx-value-flag')].map((f) => f.textContent?.trim());
    expect(flags).toEqual(['Source flag: provisional', 'Source flag: provisional']);
    const colour = north.querySelector('td:last-child')!;
    expect(colour.querySelector('[title]')?.textContent?.trim()).toMatch(
      /^(low|middle|high) \/ (low|middle|high)$/,
    );
    expect(colour.querySelector('[title]')?.getAttribute('title')).toMatch(
      /^Population: (low|middle|high) third; Population: (low|middle|high) third$/,
    );
    expect(colour.querySelector('.swatch')).not.toBeNull();

    const blobs: Blob[] = [];
    vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
      blobs.push(blob as Blob);
      return 'blob:test';
    });
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    try {
      table.querySelector<HTMLButtonElement>('lx-geo-value-table .toolbar button')!.click();
    } finally {
      vi.restoreAllMocks();
    }
    const lines = (await blobs[0].text()).replace('\uFEFF', '').split('\r\n');
    expect(lines[0]).toContain(
      'value_2 (Population (2024)),unit_2,flag_2,flag_2_meaning,map_colour',
    );
    expect(lines.some((l) => l.startsWith('#,'))).toBe(true); // credits of both datasets follow the table
  });

  it('writes both flags into the bivariate hover text', async () => {
    const { map } = await openGodsEye(
      '/gods-eye?layer=xx-population/population&compare=xx-households/population',
      new FlaggedDataSource(),
    );
    expect(map().describePlace()!('XX1')).toEqual([
      'Population (2024): 100 people (provisional)',
      'Population (2024): 100 people (provisional)',
    ]);
  });
});
