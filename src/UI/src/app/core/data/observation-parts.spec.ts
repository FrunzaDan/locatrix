import { ObservationsManifest, ObservationsYearPart } from '../../interfaces/observations';
import { coveragePeriods, isManifest, joinParts, partsOf, yearOf } from './observation-parts';

describe('observation parts', () => {
  const manifest: ObservationsManifest = {
    datasetId: 'budget',
    version: '20261203-abcdef12',
    columns: ['indicator', 'geo', 'period', 'value'],
    parts: [
      {
        year: '2023',
        path: 'datasets/budget/years/2023.json',
        observationCount: 1,
        hash: '11111111',
      },
      {
        year: '2024',
        path: 'datasets/budget/years/2024.json',
        observationCount: 2,
        hash: '22222222',
      },
    ],
    coverage: { revenue: { lau: ['2023', '2024', '2024-06'], country: ['2024'] } },
    earlier: {},
  };
  const part = (rows: ObservationsYearPart['rows']): ObservationsYearPart => ({
    datasetId: 'budget',
    year: rows[0]?.[2].slice(0, 4) ?? '2023',
    columns: ['indicator', 'geo', 'period', 'value'],
    rows,
  });

  it('tells a manifest from a whole file', () => {
    expect(isManifest(manifest)).toBe(true);
    expect(
      isManifest({ datasetId: 'budget', version: '', columns: manifest.columns, rows: [] }),
    ).toBe(false);
  });

  it('joins the yearly files in order under the manifest version', () => {
    const joined = joinParts(manifest, manifest.parts, [
      part([['revenue', 'RO_1017', '2023', 1]]),
      part([
        ['revenue', 'RO_1017', '2024', 2],
        ['revenue', 'RO_1017', '2024-06', 3],
      ]),
    ]);
    expect(joined.version).toBe('20261203-abcdef12');
    expect(joined.rows.map((r) => r[2])).toEqual(['2023', '2024', '2024-06']);
  });

  it('keeps the manifest’s credits (ADR-0025 amendment), or the bare licence of an older file', () => {
    const credited: ObservationsManifest = {
      ...manifest,
      attribution: 'Source: Test office',
      sources: [],
      contents: [{ type: 'dataset', id: 'budget', title: 'Budget', sources: [] }],
      disclaimer: 'Disclaimer.',
    };
    const rows = [part([['revenue', 'RO_1017', '2023', 1]]), part([]), part([])];
    const joined = joinParts(credited, credited.parts.slice(0, 1), rows.slice(0, 1));
    expect(Object.keys(joined)).toEqual([
      'datasetId',
      'version',
      'attribution',
      'sources',
      'contents',
      'disclaimer',
      'columns',
      'rows',
    ]);
    expect(joined.contents?.[0].id).toBe('budget');
    const licence = { id: 'ODbL-1.0', name: 'ODbL', url: 'https://example.org' };
    expect(
      joinParts({ ...manifest, licence }, manifest.parts.slice(0, 1), rows.slice(0, 1)).licence,
    ).toEqual(licence);
  });

  it('refuses a yearly file that does not match the manifest', () => {
    expect(() => joinParts(manifest, manifest.parts, [part([]), part([])])).toThrowError(/2023/);
    expect(() =>
      joinParts(manifest, manifest.parts, [part([['revenue', 'RO_1017', '2023', 1]])]),
    ).toThrowError(/1 of 2/);
    // A flag where the manifest's columns have none.
    const flagged: ObservationsYearPart = {
      ...part([]),
      columns: ['indicator', 'geo', 'period', 'value', 'flag'],
      rows: [['revenue', 'RO_1017', '2023', 1, 'p']],
    };
    expect(() => joinParts(manifest, manifest.parts.slice(0, 1), [flagged])).toThrowError(/2023/);
  });

  it('joins only the years asked for, and reads periods per level from the coverage', () => {
    const selected = partsOf(manifest, ['2024', '1999']);
    expect(selected.map((p) => p.year)).toEqual(['2024']);
    const joined = joinParts(manifest, selected, [
      part([
        ['revenue', 'RO_1017', '2024', 2],
        ['revenue', 'RO_1017', '2024-06', 3],
      ]),
    ]);
    expect(joined.rows.length).toBe(2);
    expect(yearOf('2024-06')).toBe('2024');
    expect(coveragePeriods(manifest, 'revenue', 'country')).toEqual(['2024']);
    expect(coveragePeriods(manifest, 'revenue', 'nuts3')).toEqual([]);
    expect(coveragePeriods(manifest, 'spending', 'lau')).toEqual([]);
  });
});
