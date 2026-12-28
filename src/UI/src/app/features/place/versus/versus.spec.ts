import { IndicatorDefinition } from '../../../interfaces/catalog';
import { GeoEntity, GeoLevel } from '../../../interfaces/geography';
import { fingerprint } from '../overview/place-overview';
import { RowView } from '../place-dataset.component';
import { SectionView } from '../place-page.views';
import { searchEntry } from '../../../shared/indicators/search';
import {
  analyticsIndicator,
  findingText,
  pairFinding,
  versusCategories,
  versusChoices,
  versusFingerprint,
  versusQuery,
  versusTabName,
  versusTarget,
} from './versus';

/** A row as the page builds it, with only what the side-by-side tab reads. */
function row(
  dataset: string,
  indicator: Partial<IndicatorDefinition> & { id: string },
  options: {
    value?: number;
    period?: string;
    rank?: number;
    meter?: number | null;
    gap?: boolean;
  } = {},
): RowView {
  const definition: IndicatorDefinition = {
    name: indicator.id,
    unit: 'persons',
    aggregation: 'sum',
    decimals: 0,
    derivedLevels: [],
    ...indicator,
  };
  const period = options.period ?? '2024';
  const value = options.value ?? 100;
  return {
    row: {
      dataset: { id: dataset, indicators: [definition], sourceIds: [`src-${dataset}`] },
      indicator: definition,
      series: [{ period, value, flag: null }],
    },
    latest: {
      period,
      value,
      of: 10,
      percentile: options.meter === null ? null : (options.meter ?? 0.5) * 100,
      ...(options.rank ? { rank: options.rank } : {}),
    },
    value: String(value),
    period,
    flag: options.gap ? { coverageGap: true } : null,
    meter: options.meter === undefined ? 0.5 : options.meter,
    from: null,
  } as unknown as RowView;
}

function section(id: string, rows: RowView[]): SectionView {
  return {
    id,
    name: id,
    notes: [],
    sources: [],
    datasets: rows.map((r) => ({
      dataset: r.row.dataset,
      rows: [r],
      compositions: [],
      from: null,
      sources: [],
    })),
    children: [],
  };
}

const entity = (id: string, level: GeoLevel = 'nuts3', parentId?: string): GeoEntity => ({
  id,
  countryCode: 'XX',
  level,
  name: `Place ${id}`,
  ...(parentId ? { parentId } : {}),
});

describe('side by side (versus)', () => {
  const north = entity('XX1', 'nuts3', 'XX');
  const south = entity('XX2', 'nuts3', 'XX');
  const country = entity('XX', 'country');
  const lookup = (id: string) =>
    ({ XX1: north, XX2: south, XX: country, OLD2: south })[id] as GeoEntity | undefined;

  it('takes a known place of the same level, refuses the place itself and other levels', () => {
    expect(versusTarget(undefined, north, lookup)).toEqual({ kind: 'none' });
    expect(versusTarget(' ', north, lookup)).toEqual({ kind: 'none' });
    expect(versusTarget('XX2', north, lookup)).toEqual({ kind: 'ok', other: south });
    expect(versusTarget('OLD2', north, lookup)).toEqual({ kind: 'ok', other: south });
    expect(versusTarget('XX1', north, lookup)).toEqual({ kind: 'self' });
    expect(versusTarget('XX', north, lookup)).toEqual({ kind: 'level', other: country });
    expect(versusTarget('nope', north, lookup)).toEqual({ kind: 'unknown', id: 'nope' });
    expect(versusTarget('XX2', undefined, lookup)).toEqual({ kind: 'none' });
  });

  it('names the tab after the other place, plainly when the address names none that fits', () => {
    expect(versusTabName({ kind: 'none' })).toBeNull();
    expect(versusTabName({ kind: 'ok', other: south })).toEqual({ name: 'Place XX2' });
    expect(versusTabName({ kind: 'self' })).toEqual({ name: null });
    expect(versusQuery('XX2')).toEqual({ tab: 'versus', vs: 'XX2', twins: null });
  });

  it('says which is higher and ranks better only for the same period', () => {
    const better = {
      id: 'income',
      aggregation: 'none' as const,
      direction: 'higher-is-better' as const,
    };
    const lowerBetter = {
      id: 'deaths',
      aggregation: 'none' as const,
      direction: 'lower-is-better' as const,
    };
    const plain = { id: 'people' };

    expect(
      pairFinding(row('d', better, { value: 5, rank: 2 }), row('d', better, { value: 9, rank: 1 })),
    ).toEqual({ kind: 'compared', higher: 'b', better: 'b' });
    expect(
      pairFinding(
        row('d', lowerBetter, { value: 5, rank: 1 }),
        row('d', lowerBetter, { value: 9, rank: 2 }),
      ),
    ).toEqual({ kind: 'compared', higher: 'b', better: 'a' });
    // No better side: higher only, never "ranks better".
    expect(
      pairFinding(row('d', plain, { value: 9, rank: 1 }), row('d', plain, { value: 5, rank: 2 })),
    ).toEqual({ kind: 'compared', higher: 'a', better: null });
    expect(pairFinding(row('d', plain, { value: 5 }), row('d', plain, { value: 5 }))).toEqual({
      kind: 'compared',
      higher: 'same',
      better: null,
    });
    expect(
      pairFinding(row('d', plain, { period: '2023' }), row('d', plain, { period: '2024' })),
    ).toEqual({ kind: 'periods', a: '2023', b: '2024' });
    expect(pairFinding(row('d', plain, { gap: true }), row('d', plain))).toEqual({ kind: 'gap' });
    expect(pairFinding(row('d', plain), null)).toEqual({ kind: 'only', side: 'a' });
    expect(pairFinding(null, row('d', plain))).toEqual({ kind: 'only', side: 'b' });
    expect(pairFinding(null, null)).toBeNull();
    // Sensitive and categorical values are shown as published, never compared.
    const sensitive = { id: 'share', sensitivity: 'identity' as const };
    expect(pairFinding(row('d', sensitive), row('d', sensitive, { value: 9 }))).toEqual({
      kind: 'unranked',
    });
  });

  it('puts the finding in words, without a computed difference', () => {
    expect(findingText({ kind: 'compared', higher: 'b', better: 'b' }, 'North', 'South')).toBe(
      'South is higher and ranks better.',
    );
    expect(findingText({ kind: 'compared', higher: 'b', better: 'a' }, 'North', 'South')).toBe(
      'South is higher; North ranks better.',
    );
    expect(findingText({ kind: 'compared', higher: 'a', better: null }, 'North', 'South')).toBe(
      'North is higher.',
    );
    expect(findingText({ kind: 'compared', higher: 'same', better: null }, 'N', 'S')).toBe(
      'Both have the same value.',
    );
    expect(findingText({ kind: 'periods', a: '2023', b: '2024' }, 'N', 'S')).toBe(
      'The latest periods differ (2023 and 2024), so they are not compared.',
    );
    expect(findingText({ kind: 'only', side: 'b' }, 'North', 'South')).toBe(
      'Only South has a value.',
    );
  });

  it('picks per category the key values both places have first, one per dataset, in catalog order', () => {
    const a = [
      section('health', [row('doctors', { id: 'doctors' })]),
      section('economy', [
        row(
          'income',
          { id: 'income', aggregation: 'none', direction: 'higher-is-better' },
          { rank: 1, value: 9 },
        ),
        row('firms', { id: 'firms', aggregation: 'none', direction: 'higher-is-better' }),
      ]),
    ];
    const b = [
      section('economy', [
        row(
          'income',
          { id: 'income', aggregation: 'none', direction: 'higher-is-better' },
          { rank: 2, value: 5 },
        ),
      ]),
      section('demographics', [row('pop', { id: 'population', concept: 'population.domicile' })]),
    ];
    const categories = versusCategories(a, b, ['economy', 'demographics', 'health'], 2026);
    expect(categories.map((c) => c.id)).toEqual(['economy', 'demographics', 'health']);
    const economy = categories[0];
    // Income (both have it) before firms (only A).
    expect(economy.pairs.map((p) => p.key)).toEqual(['income/income', 'firms/firms']);
    expect(economy.pairs[0].finding).toEqual({ kind: 'compared', higher: 'a', better: 'a' });
    expect(economy.pairs[1].b).toBeNull();
    expect(economy.sourceIds).toEqual(['src-income', 'src-firms']);
    expect(categories[1].pairs[0].a).toBeNull();
    expect(analyticsIndicator(categories)).toEqual({ datasetId: 'income', indicatorId: 'income' });
  });

  it('writes both values with the decimals that tell them apart when one is said to be higher', () => {
    const share = { id: 'share', unit: '%', aggregation: 'none' as const, decimals: 1 };
    const pair = (a: number, b: number) =>
      versusCategories(
        [section('s', [row('d', share, { value: a })])],
        [section('s', [row('d', share, { value: b })])],
        [],
        2026,
      )[0].pairs[0];
    const close = pair(22.9576, 23.0047);
    expect([close.a?.value, close.b?.value]).toEqual(['22.96 %', '23.00 %']);
    expect(close.finding).toEqual({ kind: 'compared', higher: 'b', better: null });
    // Already told apart, or equal: as the page writes them elsewhere.
    expect(pair(20, 30).a?.value).toBe('20');
    expect(pair(20, 20).a?.value).toBe('20');
  });

  it('shows the figures the country names after the populations, each once, from a dataset both places are in', () => {
    const people = row('pop', { id: 'population', concept: 'population.domicile' });
    const local = row('local', { id: 'births', unit: '%' });
    const wide = row('wide', { id: 'births', unit: '%' });
    const better = ['x', 'y', 'z'].map((id) =>
      row(id, { id, aggregation: 'none', direction: 'higher-is-better' }),
    );
    const older = row('older', { id: 'share', unit: '%' });
    const named = [
      [
        { datasetId: 'local', indicatorId: 'births' },
        { datasetId: 'wide', indicatorId: 'births' },
      ],
      [{ datasetId: 'older', indicatorId: 'share' }],
    ];
    const keys = (a: RowView[], b: RowView[], names = named) =>
      versusCategories([section('s', a)], [section('s', b)], [], 2026, names)[0].pairs.map(
        (p) => p.key,
      );
    const all = [...better, people, older, wide];
    // Only one place is in the local dataset: births come from the one both are in.
    expect(keys([...all, local], all)).toEqual(['pop/population', 'wide/births', 'older/share']);
    expect(keys([people, local], [people])).toEqual(['pop/population', 'local/births']);
    expect(keys(all, all, [])).toEqual(['pop/population', 'x/x', 'y/y']);
  });

  it('shows a category without a ranked key value by its plain values, never a sensitive one', () => {
    const categorical = row('party', { id: 'party', categories: [{ code: 1, label: 'A' }] });
    const sensitive = row('ethnic', { id: 'share', sensitivity: 'identity' });
    const [civic] = versusCategories(
      [section('civic', [categorical, sensitive])],
      [section('civic', [categorical])],
      [],
      2026,
    );
    expect(civic.pairs.map((p) => p.key)).toEqual(['party/party']);
    expect(civic.pairs[0].finding).toEqual({ kind: 'unranked' });
    expect(versusCategories([section('civic', [sensitive])], [], [], 2026)).toEqual([]);
  });

  it('lays both fingerprints on the same lanes, in catalog order', () => {
    const a = fingerprint([section('economy', [row('i', { id: 'i' }, { meter: 0.95 })])]);
    const b = fingerprint([
      section('economy', [row('i', { id: 'i' }, { meter: 0.05 })]),
      section('health', [row('h', { id: 'h' }, { meter: 0.5 })]),
    ]);
    const rows = versusFingerprint(a, b, ['health', 'economy']);
    expect(rows.map((r) => r.id)).toEqual(['health', 'economy']);
    expect(rows[0].a).toEqual([]);
    expect(rows[1].counts).toEqual({ a: { top: 1, bottom: 0 }, b: { top: 0, bottom: 1 } });
  });

  it('finds places of the same level by name or parent, never the place itself', () => {
    const places = [
      north,
      south,
      country,
      { ...entity('XX3', 'nuts3', 'XX'), name: 'Southwest' },
      { ...entity('XX4', 'lau', 'XX2'), name: 'South Town' },
    ];
    const parent = (id: string | undefined) => (id === 'XX' ? 'Testland' : null);
    const found = versusChoices(places, north, [], 'place', parent);
    expect(found.items.map((c) => c.id)).toEqual(['XX2']);
    expect(found.items[0]).toEqual({ id: 'XX2', name: 'Place XX2', parent: 'Testland' });
    expect(versusChoices(places, north, ['XX2'], 'place', parent).total).toBe(0);
    expect(versusChoices(places, north, [], 'south', parent).items.map((c) => c.id)).toEqual([
      'XX3',
    ]);
    expect(versusChoices(places, north, [], 'south testland', parent).total).toBe(1);
    expect(versusChoices(places, north, [], '', parent).total).toBe(0);
    // The page finds a place by its other names too (PlaceSearch).
    const named = versusChoices(places, north, [], 'other', parent, 8, undefined, (e, choice) =>
      searchEntry(choice, e.name, [], [], 0, { names: e.id === 'XX3' ? ['Other'] : [], kinds: [] }),
    );
    expect(named.items.map((c) => c.id)).toEqual(['XX3']);
  });
});
