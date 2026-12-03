import {
  indicatorScale,
  quantileScale,
  referenceScale,
  verdictOf,
  verdictText,
} from './color-scale';
import { toCsv, slug } from './export';
import { formatDelta, formatPeriod, formatRank, formatValue } from './format';
import { CHART_INK, DIVERGING, SEQUENTIAL_BLUE, SEQUENTIAL_ORANGE } from './palette';
import { fold, lowerFirst } from './text';
import { bandOf, bandRangeText } from './value-bands';
import { OverlayProperty } from '../interfaces/catalog';
import { groupIndicators } from './indicator-groups';
import { testDataset } from '../testing/fake-data-source';

describe('format', () => {
  it('formats periods', () => {
    expect(formatPeriod('2026-06')).toBe('Jun 2026');
    expect(formatPeriod('2024')).toBe('2024');
    expect(formatPeriod('2024-Q2')).toBe('Q2 2024');
  });

  it('formats values with units', () => {
    expect(formatValue(3.2, 'percent', 2)).toBe('3.20 %');
    expect(formatValue(555957, 'persons')).toBe('555,957 people');
    expect(formatValue(1, 'persons')).toBe('1 person');
    expect(formatValue(undefined, 'persons')).toBe('–');
  });

  it('formats ranks with English ordinals and says what rank 1 is', () => {
    expect(formatRank(1, 42)).toBe('highest of 42');
    expect(formatRank(2, 42)).toBe('2nd highest of 42');
    expect(formatRank(3, 42)).toBe('3rd highest of 42');
    expect(formatRank(11, 42)).toBe('11th highest of 42');
    expect(formatRank(22, 42)).toBe('22nd highest of 42');
    expect(formatRank(null, 42)).toBe('–');
    expect(formatRank(3002, 3181)).toBe('3,002nd highest of 3,181');
    expect(formatRank(1, 42, 'best')).toBe('best of 42');
    expect(formatRank(5, 42, 'best')).toBe('5th best of 42');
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

describe('referenceScale (better or worse than the national value)', () => {
  // Unemployment-like rates around a national value of 3: lower is better.
  const rates = [1, 1.5, 2, 2.5, 3, 3.5, 4, 5, 6];
  const scale = referenceScale(rates, { value: 3, label: 'Country', direction: 'lower-is-better' });

  it('says which side of the reference is better', () => {
    expect(verdictOf(2, 3, 'lower-is-better')).toBe('better');
    expect(verdictOf(4, 3, 'lower-is-better')).toBe('worse');
    expect(verdictOf(4, 3, 'higher-is-better')).toBe('better');
    expect(verdictOf(3, 3, 'higher-is-better')).toBe('same');
    expect(verdictText('worse', 'Country')).toBe('Worse than Country');
  });

  it('colours the better side blue and the worse side red, darker further from the reference', () => {
    expect(DIVERGING.better).toContain(scale.colorFor(2.5));
    expect(DIVERGING.worse).toContain(scale.colorFor(3.5));
    expect(scale.colorFor(1)).toBe(DIVERGING.better[DIVERGING.better.length - 1]);
    expect(scale.colorFor(6)).toBe(DIVERGING.worse[DIVERGING.worse.length - 1]);
    expect(scale.colorFor(3)).toBe(DIVERGING.same);
    expect(scale.colorFor(undefined)).toBe(CHART_INK.noData);
  });

  it('lists classes best first, each in value terms with its verdict', () => {
    const verdicts = scale.classes.map((c) => c.verdict);
    expect(verdicts.indexOf('same')).toBeGreaterThan(verdicts.lastIndexOf('better'));
    expect(verdicts.indexOf('worse')).toBeGreaterThan(verdicts.indexOf('same'));
    for (const c of scale.classes) {
      expect(c.from).toBeLessThanOrEqual(c.to);
      if (c.verdict === 'better') {
        expect(c.to).toBeLessThanOrEqual(3);
      }
      if (c.verdict === 'worse') {
        expect(c.from).toBeGreaterThanOrEqual(3);
      }
    }
    expect(scale.classes.find((c) => c.verdict === 'better')?.from).toBe(1);
    expect(scale.classes.at(-1)?.to).toBe(6);
  });

  it('falls back to neutral quantiles without a direction or a reference value', () => {
    expect(
      indicatorScale(rates, undefined, { value: 3, label: 'Country' }).reference,
    ).toBeUndefined();
    expect(
      indicatorScale(rates, 'lower-is-better', { value: undefined, label: 'Country' }).reference,
    ).toBeUndefined();
    expect(
      indicatorScale(rates, 'lower-is-better', { value: 3, label: 'Country' }).reference?.value,
    ).toBe(3);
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

  it('appends notes after the table as "#" rows as wide as the table', () => {
    expect(toCsv(['a', 'b', 'c'], [[1, 2, 3]], ['Source: X', 'r = 0.5; n = 3'])).toBe(
      'a,b,c\r\n1,2,3\r\n#,Source: X,\r\n#,"r = 0.5; n = 3",',
    );
    expect(toCsv(['a'], [[1]], ['note'])).toBe('a\r\n1\r\n#,note');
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

describe('groupIndicators', () => {
  const option = (id: string, geoLevels: ReturnType<typeof testDataset>['geoLevels']) => {
    const dataset = testDataset({ id, title: id, geoLevels });
    const indicator = dataset.indicators[0];
    return {
      key: `${id}/${indicator.id}`,
      ref: { datasetId: id, indicatorId: indicator.id },
      dataset,
      indicator,
    };
  };
  const options = [option('regions', ['country', 'nuts3']), option('towns', ['lau'])];
  const ids = (level?: Parameters<typeof groupIndicators>[1]) =>
    groupIndicators(options, level).map((g) => g.label);

  it('keeps the datasets published at a level, or at any of several levels', () => {
    expect(ids()).toEqual(['regions', 'towns']);
    expect(ids('nuts3')).toEqual(['regions']);
    expect(ids(['nuts3', 'lau'])).toEqual(['regions', 'towns']);
    expect(ids(['nuts1'])).toEqual([]);
  });
});
