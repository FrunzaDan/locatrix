import { fitStandouts } from '../../../shared/analytics/standouts';
import { STANDOUTS_FIXTURE } from '../../../testing/analytics-fixtures';
import { standoutRows, standoutsCsv } from './standouts-report';

describe('standouts report (ADR-0087)', () => {
  const f = STANDOUTS_FIXTURE;
  const fit = fitStandouts(f.ids, f.y, [f.controls.size, f.controls.wealth])!;
  const map = (values: readonly number[]) => new Map(f.ids.map((id, i) => [id, values[i]]));
  const rows = standoutRows(fit, (id) => `Place ${id}`, map(f.y), [
    map(f.controls.size),
    map(f.controls.wealth),
  ]);

  it('joins every fitted place with its name and values, furthest above first', () => {
    expect(rows.map((r) => r.id).slice(0, 3)).toEqual(['P9', 'P10', 'P8']);
    expect(rows[0]).toMatchObject({ name: 'Place P9', value: 45, controls: [90, 6.5] });
    expect(rows.at(-1)?.id).toBe('P2');
  });

  it('writes machine numbers under English column names', () => {
    const csv = standoutsCsv(rows, {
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
      'rank_0_100',
      'expected_rank',
      'z',
    ]);
    expect(csv.rows[0]).toEqual(['P9', 'Place P9', 45, 90, 6.5, 100, 52.8889, 1.9982]);
  });
});
