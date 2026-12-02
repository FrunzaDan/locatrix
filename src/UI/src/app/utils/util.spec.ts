import { quantileScale } from './color-scale';
import { toCsv, slug } from './export';
import { formatDelta, formatPeriod, formatRank, formatValue } from './format';
import { CHART_INK, SEQUENTIAL_BLUE, SEQUENTIAL_ORANGE } from './palette';
import { fold, lowerFirst } from './text';
import { bandOf, bandRangeText } from './value-bands';
import { OverlayProperty } from '../interfaces/catalog';

describe('format', () => {
  it('formats periods', () => {
    expect(formatPeriod('2026-06')).toBe('Jun 2026');
    expect(formatPeriod('2024')).toBe('2024');
    expect(formatPeriod('2024-Q2')).toBe('Q2 2024');
  });

  it('formats values with units', () => {
    expect(formatValue(3.2, 'percent', 2)).toBe('3.20 %');
    expect(formatValue(555957, 'persons')).toBe('555,957 people');
    expect(formatValue(undefined, 'persons')).toBe('–');
  });

  it('formats ranks with English ordinals', () => {
    expect(formatRank(1, 42)).toBe('1st of 42');
    expect(formatRank(2, 42)).toBe('2nd of 42');
    expect(formatRank(3, 42)).toBe('3rd of 42');
    expect(formatRank(11, 42)).toBe('11th of 42');
    expect(formatRank(22, 42)).toBe('22nd of 42');
    expect(formatRank(null, 42)).toBe('–');
    expect(formatRank(3002, 3181)).toBe('3,002nd of 3,181');
  });

  it('formats signed deltas', () => {
    expect(formatDelta(1.234, '%')).toBe('+1.2 %');
    expect(formatDelta(-0.4, 'pp')).toBe('−0.4 pp');
  });
});

describe('quantileScale', () => {
  it('maps low values to light and high values to dark steps', () => {
    const scale = quantileScale([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14]);
    expect(scale.colorFor(1)).toBe(SEQUENTIAL_BLUE[0]);
    expect(scale.colorFor(14)).toBe(SEQUENTIAL_BLUE[SEQUENTIAL_BLUE.length - 1]);
    expect(scale.colorFor(undefined)).toBe(CHART_INK.noData);
  });

  it('handles empty input', () => {
    expect(quantileScale([]).classes).toEqual([]);
  });

  it('spreads the classes over another ramp when given one', () => {
    const scale = quantileScale([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 5, SEQUENTIAL_ORANGE);
    expect(scale.classes.length).toBe(5);
    expect(scale.colorFor(1)).toBe(SEQUENTIAL_ORANGE[0]);
    expect(scale.colorFor(10)).toBe(SEQUENTIAL_ORANGE[4]);
  });
});

describe('export', () => {
  it('escapes CSV fields', () => {
    expect(
      toCsv(
        ['a', 'b'],
        [
          ['x,y', 'say "hi"'],
          [1, null],
        ],
      ),
    ).toBe('a,b\r\n"x,y","say ""hi"""\r\n1,');
  });

  it('slugifies Romanian names', () => {
    expect(slug('Bistrița-Năsăud 2024')).toBe('bistrita-nasaud-2024');
  });
});

describe('fold', () => {
  it('ignores case and diacritics, including both cedilla and comma forms', () => {
    expect(fold('Brașov')).toBe('brasov');
    expect(fold('BRAŞOV')).toBe('brasov');
    expect(fold('Timiș')).toBe(fold('TIMIS'));
  });
});

describe('lowerFirst', () => {
  it('lower-cases only the first letter, keeping acronyms', () => {
    expect(lowerFirst('Municipality (UAT)')).toBe('municipality (UAT)');
    expect(lowerFirst('')).toBe('');
  });
});

describe('value bands', () => {
  const pm10: OverlayProperty = {
    id: 'pm10Mean',
    name: 'PM10 annual mean',
    kind: 'number',
    unit: 'µg/m³',
    decimals: 1,
    bands: [
      { upTo: 20, rating: 'good', label: 'Meets the 2030 EU limit' },
      { upTo: 40, rating: 'fair', label: "Meets today's EU limit, not the 2030 one" },
      { rating: 'poor', label: "Above today's EU limit" },
    ],
  };

  it('puts a value equal to a limit in the band that meets it', () => {
    expect([0, 20, 20.01, 40, 40.5].map((v) => bandOf(pm10.bands!, v).rating)).toEqual([
      'good',
      'good',
      'fair',
      'fair',
      'poor',
    ]);
  });

  it('describes each range without trailing decimals on whole limits', () => {
    expect([0, 1, 2].map((i) => bandRangeText(pm10, i))).toEqual([
      'Up to 20 µg/m³',
      'Over 20, up to 40 µg/m³',
      'Over 40 µg/m³',
    ]);
  });
});
