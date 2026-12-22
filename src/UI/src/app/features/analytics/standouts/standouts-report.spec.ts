import { fitStandouts } from '../../../shared/analytics/standouts';
import { STANDOUTS_FIXTURE } from '../../../testing/analytics-fixtures';
import { standoutRows, standoutsCsv } from './standouts-report';

describe('standouts report (ADR-0087)', () => {
  const f = STANDOUTS_FIXTURE;
  const fit = fitStandouts(f.ids, f.y, [f.controls.size, f.controls.wealth])!;
  const map = (values: readonly number[]) => new Map(f.ids.map((id, i) => [id, values[i]]));
  const nameOf = (id: string) => `Place ${id}`;
  const rows = standoutRows(fit, (id) => `${nameOf(id)}, Parent`, map(f.y), [
    map(f.controls.size),
    map(f.controls.wealth),
  ]);

  it('joins every fitted place with its name and values, furthest above first', () => {
    expect(rows.map((r) => r.id).slice(0, 3)).toEqual(['P9', 'P10', 'P8']);
    expect(rows[0]).toMatchObject({ name: 'Place P9, Parent', value: 45, controls: [90, 6.5] });
    expect(rows.at(-1)?.id).toBe('P2');
  });

  it('writes machine numbers under English column names', () => {
    const csv = standoutsCsv(rows, nameOf, {
      levelNoun: 'county',
      indicator: 'Doctors 2024',
      unit: 'per 1,000',
      controls: [
        { label: 'Size: Density 2024', unit: 'inhabitants/km²' },
        { label: 'Wealth: Income 2024', unit: 'EUR' },
      ],
    });
    expect(csv.header).toEqual([
      'geo_id',
      'county',
      'Doctors 2024 [per 1,000]',
      'Size: Density 2024 [inhabitants/km²]',
      'Wealth: Income 2024 [EUR]',
      'value_percentile_0_100',
      'expected_value_percentile',
      'z',
    ]);
    // The id tells the places apart, so the file keeps the name as published.
    expect(csv.rows[0]).toEqual(['P9', 'Place P9', 45, 90, 6.5, 100, 52.8889, 1.9982]);
  });

  it('says the share of places for a direction, flipped when lower is better', () => {
    const columns = { levelNoun: 'county', indicator: 'X', unit: 'u', controls: [] };
    const higher = standoutsCsv(rows, nameOf, { ...columns, direction: 'higher-is-better' });
    const lower = standoutsCsv(rows, nameOf, { ...columns, direction: 'lower-is-better' });
    expect(higher.header).toContain('ranks_above_pct_of_places');
    expect(higher.rows[0][5]).toBe(100);
    expect(lower.rows[0][5]).toBe(0);
    expect(lower.rows[0][6]).toBeCloseTo(100 - 52.8889, 3);
  });
});
