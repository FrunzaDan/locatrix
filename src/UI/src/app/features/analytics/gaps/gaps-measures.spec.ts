import { LinksArtifact } from '../../../interfaces/links';
import { periodSpread } from '../../../shared/analytics/inequality';
import {
  changeModes,
  measureDecimals,
  measureUnit,
  measureValue,
  offeredMeasures,
  sizeControl,
} from './gaps-measures';
import { gapsNotes } from './gaps-report';

describe('Gaps measures (wave 20b)', () => {
  it('offers Gini and the ratios only with a ratio basis', () => {
    expect(offeredMeasures('rate')).toEqual(['gini', 'cv', 'ratio', 'gap']);
    expect(offeredMeasures(null)).toEqual(['sd', 'gap']);
  });

  it('gives the gap between two percentages in points, like the changes', () => {
    expect(measureUnit('gap', '%')).toBe('pp');
    expect(measureUnit('gap', 'EUR')).toBe('EUR');
    expect(measureUnit('sd', '°C')).toBe('°C');
    expect(measureUnit('gini', '%')).toBe('');
    expect(measureUnit(null, '%')).toBe('');
    expect(measureDecimals('gap', { unit: '%', decimals: 0 })).toBe(1);
    expect(measureDecimals('gap', { unit: 'EUR', decimals: 0 })).toBe(0);
  });

  it('measures change as the value views do', () => {
    expect(changeModes({ aggregation: 'sum' })).toEqual(['pct']);
    expect(changeModes({ aggregation: 'none' })).toEqual(['diff', 'pct']);
    expect(changeModes({ aggregation: 'none', kind: 'modelled' })).toEqual(['diff']);
    expect(changeModes(undefined)).toEqual([]);
  });

  it('reads the size control of the level from the links', () => {
    const links: LinksArtifact = {
      schemaVersion: 5,
      generatedAt: '',
      levels: [
        {
          countryCode: 'XX',
          level: 'lau',
          indicatorsTested: 0,
          pairsTested: 0,
          pairsStrong: 0,
          controls: [
            { id: 'wealth', indicator: { datasetId: 'w', indicatorId: 'w', period: '2024' } },
            { id: 'size', indicator: { datasetId: 'd', indicatorId: 'd', period: '2026' } },
          ],
          links: [],
        },
      ],
    };
    expect(sizeControl(links, 'XX', 'lau')?.datasetId).toBe('d');
    expect(sizeControl(links, 'XX', 'nuts3')).toBeNull();
    expect(sizeControl(undefined, 'XX', 'lau')).toBeNull();
  });

  it('gives no standard deviation for one place, and notes changing counts and breaks', () => {
    const one = periodSpread('2020', new Map([['a', 3]]), null);
    expect(measureValue(one, 'sd')).toBeNull();
    const five = new Map(['a', 'b', 'c', 'd', 'e'].map((id, i) => [id, i + 1] as [string, number]));
    const six = new Map([...five, ['f', 9] as [string, number]]);
    const notes = gapsNotes({
      levelNoun: 'region',
      indicator: {
        id: 'x',
        name: 'X',
        unit: '%',
        aggregation: 'none',
        decimals: 0,
        derivedLevels: [],
      },
      basis: 'rate',
      periods: [
        { period: '2020', seriesBreak: false },
        { period: '2021', seriesBreak: true },
      ],
      gaps: { places: 1, labels: ['none mapped'] },
      spreads: [periodSpread('2020', five, 'rate'), periodSpread('2021', six, 'rate')],
      levelCount: (n) => `${n} regions`,
    });
    expect(notes.some((n) => n.includes('between 5 and 6'))).toBe(true);
    expect(notes.some((n) => n.includes('none mapped') && n.includes('1 regions'))).toBe(true);
    expect(notes.some((n) => n.includes('break in the series at 2021'))).toBe(true);
    expect(notes[0]).toContain('Each region counts once');
  });
});
