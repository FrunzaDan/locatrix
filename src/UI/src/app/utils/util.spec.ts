import {
  aboveText,
  AVERAGE_LABEL,
  comparisonText,
  indicatorScale,
  quantileScale,
  verdictClass,
  verdictIcon,
  referenceScale,
  verdictOf,
  verdictText,
} from './color-scale';
import { toCsv, slug } from './export';
import { formatDelta, formatPeriod, formatRank, formatValue } from './format';
import {
  ABOVE_SAME,
  aboveArm,
  BELOW_YELLOWS,
  CHART_INK,
  NO_DATA,
  paletteTokens,
  RATING,
  RATING_NEUTRAL,
  RATING_SAME,
  ratingArm,
  ratingColor,
  SEQUENTIAL_BLUE,
  SEQUENTIAL_ORANGE,
} from './palette';
import { fold, lowerFirst } from './text';
import { bandOf, bandRangeText } from './value-bands';
import { OverlayProperty } from '../interfaces/catalog';
import { featuredFirst, groupIndicators, rankedFirst } from './indicator-groups';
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

describe('rating scale', () => {
  it('has 21 nuances from dark red through neutral yellow to dark green, and grey for no data', () => {
    expect(RATING.length).toBe(21);
    expect(RATING_NEUTRAL).toBe(10);
    expect(ratingColor(-1)).toBe(RATING[0]);
    expect(ratingColor(0)).toBe(RATING_SAME);
    expect(ratingColor(1)).toBe(RATING[20]);
    expect(ratingColor(5)).toBe(RATING[20]);
    expect(ratingColor(Number.NaN)).toBe(NO_DATA);
    expect(RATING).not.toContain(NO_DATA);
    expect(new Set(RATING).size).toBe(RATING.length);
  });

  it('spreads a few classes over one side, nearest the yellow first and the darkest last', () => {
    expect(ratingArm('better', 1)).toEqual([RATING[20]]);
    expect(ratingArm('worse', 1)).toEqual([RATING[0]]);
    expect(ratingArm('better', 4)).toEqual([RATING[13], RATING[15], RATING[18], RATING[20]]);
    expect(ratingArm('worse', 3)).toEqual([RATING[7], RATING[3], RATING[0]]);
    expect(ratingArm('better', 50)).toHaveLength(10);
  });

  it('exposes the palette to stylesheets as custom properties', () => {
    const tokens = paletteTokens();
    expect(tokens['--lx-rating-0']).toBe(RATING[0]);
    expect(tokens['--lx-rating-20']).toBe(RATING[20]);
    expect(tokens['--lx-no-data']).toBe(NO_DATA);
    expect(tokens['--lx-same']).toBe(RATING_SAME);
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

  it('colours the better side green and the worse side red, darker further from the reference', () => {
    const greens = RATING.slice(RATING_NEUTRAL + 1) as readonly string[];
    const reds = RATING.slice(0, RATING_NEUTRAL) as readonly string[];
    expect(greens).toContain(scale.colorFor(2.5));
    expect(reds).toContain(scale.colorFor(3.5));
    expect(scale.colorFor(1)).toBe(RATING[RATING.length - 1]);
    expect(scale.colorFor(6)).toBe(RATING[0]);
    expect(scale.colorFor(3)).toBe(RATING_SAME);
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

  it('compares a rate with the national value and a total with the average of the places', () => {
    const rate = indicatorScale(
      rates,
      { direction: 'lower-is-better', aggregation: 'none' },
      { value: 3, label: 'Country' },
    ).reference;
    expect(rate).toMatchObject({ value: 3, label: 'Country', sense: 'better' });

    // The national value of a total is the sum of all places: the mean of the places is the reference instead.
    const total = indicatorScale(
      [10, 20, 60],
      { aggregation: 'sum' },
      { value: 90, label: 'Country' },
    ).reference;
    expect(total).toMatchObject({ value: 30, label: AVERAGE_LABEL, sense: 'above' });

    // A rate without a national value falls back to the average too.
    expect(
      indicatorScale(rates, { aggregation: 'none' }, { value: undefined, label: 'Country' })
        .reference?.value,
    ).toBeCloseTo(rates.reduce((a, b) => a + b, 0) / rates.length);
    expect(
      indicatorScale([], { aggregation: 'none' }, { value: 3, label: 'Country' }).reference,
    ).toBeUndefined();
  });

  it('colours a reference without a better side green above and yellow below, never red', () => {
    const scale = indicatorScale(
      [10, 20, 30, 40, 50],
      { aggregation: 'sum' },
      { value: undefined, label: 'Country' },
    );
    expect(scale.colorFor(30)).toBe(ABOVE_SAME);
    expect(RATING.slice(RATING_NEUTRAL + 1)).toContain(scale.colorFor(50));
    expect(BELOW_YELLOWS).toContain(scale.colorFor(10));
    expect(scale.colorFor(10)).toBe(BELOW_YELLOWS[BELOW_YELLOWS.length - 1]);
    for (const c of scale.classes) {
      expect(RATING.slice(0, RATING_NEUTRAL)).not.toContain(c.color);
    }
    expect(aboveText('better', 'the average')).toBe('Higher than the average');
    expect(comparisonText('worse', scale.reference!)).toBe('Lower than the average');
    expect(verdictIcon('worse', 'above')).toBe('arrow_downward');
    expect(verdictClass('worse', 'above')).toBe('lx-verdict-lower');
    expect(verdictClass('worse', 'better')).toBe('lx-verdict-worse');
    expect(aboveArm('lower', 4)).toEqual([
      BELOW_YELLOWS[2],
      BELOW_YELLOWS[4],
      BELOW_YELLOWS[7],
      BELOW_YELLOWS[9],
    ]);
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

  it('leaves a leading acronym as it is', () => {
    expect(lowerFirst('UAT')).toBe('UAT');
    expect(lowerFirst('NUTS 3 region')).toBe('NUTS 3 region');
    expect(lowerFirst('Județ')).toBe('județ');
    expect(lowerFirst('A')).toBe('a');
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

  it('puts the indicators that may be ranked first, so a default is never a sensitive or categorical one', () => {
    const plain = option('plain', ['nuts3']);
    const civic = { ...option('civic', ['nuts3']) };
    const sensitive = {
      ...civic,
      indicator: { ...civic.indicator, sensitivity: 'civic' as const },
    };
    const coded = option('coded', ['nuts3']);
    const categorical = {
      ...coded,
      indicator: {
        ...coded.indicator,
        categories: [
          { code: 1, label: 'A' },
          { code: 2, label: 'B' },
        ],
      },
    };
    const projected = option('projected', ['nuts3']);
    const modelled = {
      ...projected,
      indicator: { ...projected.indicator, kind: 'modelled' as const },
    };
    const byKey = new Map([sensitive, categorical, modelled, plain].map((o) => [o.key, o]));
    expect(
      rankedFirst([sensitive.key, modelled.key, categorical.key, plain.key], (k) => byKey.get(k)),
    ).toEqual([plain.key, modelled.key, sensitive.key, categorical.key]);
    expect(rankedFirst([sensitive.key], (k) => byKey.get(k))).toEqual([sensitive.key]);
  });

  it("opens on the country's featured indicators, KPIs then rankings, when they may be ranked (wave 16)", () => {
    const a = option('a', ['lau']);
    const b = option('b', ['nuts3']);
    const c = option('c', ['nuts3']);
    const civic = option('civic', ['nuts3']);
    const sensitive = {
      ...civic,
      indicator: { ...civic.indicator, sensitivity: 'civic' as const },
    };
    const byKey = new Map([a, b, c, sensitive].map((o) => [o.key, o]));
    const keys = [sensitive.key, a.key, b.key, c.key];
    const look = (k: string) => byKey.get(k);
    // c (a KPI) and b (a ranking, also listed twice) go first; the sensitive one never, the unknown one is skipped.
    expect(
      featuredFirst(
        keys,
        [c.ref, sensitive.ref, { datasetId: 'gone', indicatorId: 'x' }, b.ref, c.ref],
        look,
      ),
    ).toEqual([c.key, b.key, a.key, sensitive.key]);
    expect(featuredFirst(keys, [], look)).toEqual(rankedFirst(keys, look));
  });
});
