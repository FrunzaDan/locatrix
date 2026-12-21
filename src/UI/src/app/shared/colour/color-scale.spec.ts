import { describe, expect, it } from 'vitest';
import {
  aboveText,
  aheadArm,
  AVERAGE_LABEL,
  categoryScale,
  citedAheadText,
  citedNationalText,
  comparisonSense,
  comparisonText,
  comparisonWithValue,
  indicatorReference,
  indicatorScale,
  periodYear,
  quantileScale,
  referenceScale,
  referenceVerdictClass,
  sensitiveScale,
  verdictClass,
  verdictIcon,
  verdictOf,
  verdictText,
} from './color-scale';
import {
  ABOVE_SAME,
  aboveArm,
  BELOW_YELLOWS,
  CATEGORICAL,
  CATEGORY_OTHER,
  CHART_INK,
  RATING,
  RATING_NEUTRAL,
  RATING_SAME,
  SEQUENTIAL,
  SEQUENTIAL_NEUTRAL,
} from '../../core/theme/palette';

const national = { value: 50, label: 'Testland' };
const values = [10, 20, 30, 40, 60, 70, 80, 90];

describe('colour scales of indicator traits (ADR-0048, ADR-0046)', () => {
  it('colours a sensitive indicator in the neutral ramp, never better/worse, even with a direction and a national value', () => {
    const scale = indicatorScale(
      values,
      { direction: 'higher-is-better', aggregation: 'none', sensitivity: 'civic' },
      national,
    );
    expect(scale.reference).toBeUndefined();
    expect(scale.unranked).toBe(true);
    for (const c of scale.classes) {
      expect(SEQUENTIAL_NEUTRAL as readonly string[]).toContain(c.color);
      expect(RATING as readonly string[]).not.toContain(c.color);
      expect(c.verdict).toBeUndefined();
    }
    expect(scale.notes?.[0]).toContain('not ranked');
    expect(sensitiveScale([]).classes).toEqual([]);
  });

  it('colours crime and justice worse above and better below, with their note and unranked (ADR-0098)', () => {
    const indicator = {
      direction: 'lower-is-better',
      aggregation: 'none',
      sensitivity: 'justice',
    } as const;
    const scale = indicatorScale(values, indicator, national);
    expect(scale.reference).toMatchObject({ sense: 'better', direction: 'lower-is-better' });
    expect(scale.unranked).toBe(true);
    expect(scale.notes?.[0]).toContain('not how much crime there is');
    expect(scale.classes.some((c) => c.verdict === 'worse')).toBe(true);
    for (const c of scale.classes) {
      expect(SEQUENTIAL_NEUTRAL as readonly string[]).not.toContain(c.color);
      expect(RATING as readonly string[]).toContain(c.color);
    }
    const total = indicatorScale(values, { ...indicator, aggregation: 'sum' }, national);
    expect(total.reference?.sense).toBe('burden');
  });

  it('compares neither a sensitive nor a categorical indicator with any reference', () => {
    expect(indicatorReference(values, { sensitivity: 'identity' }, national)).toBeUndefined();
    expect(
      indicatorReference(values, { categories: [{ code: 1, label: 'A' }] }, national),
    ).toBeUndefined();
    expect(indicatorReference(values, { aggregation: 'none' }, national)?.value).toBe(50);
  });

  it('gives a categorical indicator one class per value in code order, with its label', () => {
    const categories = Array.from({ length: 10 }, (_, i) => ({ code: i + 1, label: `P${i + 1}` }));
    const scale = indicatorScale([1, 2, 3], { categories, sensitivity: 'civic' }, national);
    expect(scale.categorical).toBe(true);
    expect(scale.unranked).toBe(true);
    expect(scale.classes.map((c) => c.label)).toEqual(categories.map((c) => c.label));
    expect(scale.classes.slice(0, 8).map((c) => c.color)).toEqual([...CATEGORICAL]);
    expect(scale.classes.slice(8).map((c) => c.color)).toEqual([CATEGORY_OTHER, CATEGORY_OTHER]);
    expect(scale.colorFor(2)).toBe(CATEGORICAL[1]);
    expect(scale.colorFor(99)).toBe(CHART_INK.noData);
    expect(scale.colorFor(undefined)).toBe(CHART_INK.noData);
    expect(categoryScale([]).classes).toEqual([]);
  });

  it("draws a value in its own colour and the others in the slots that look like no party's", () => {
    const scale = categoryScale([
      { code: 1, label: 'Red party', color: '#D62B2B' },
      { code: 2, label: 'A' },
      { code: 3, label: 'Blue party', color: '#1f5fbf' },
      { code: 4, label: 'B' },
      { code: 5, label: 'C' },
      { code: 6, label: 'D' },
    ]);
    expect(scale.classes.map((c) => c.color)).toEqual([
      '#d62b2b',
      CATEGORICAL[1],
      '#1f5fbf',
      CATEGORICAL[4],
      CATEGORICAL[6],
      CATEGORY_OTHER,
    ]);
  });

  it('says the money basis once with the legend, and keeps the reference colours of a plain money indicator', () => {
    const scale = indicatorScale(
      values,
      { aggregation: 'sum', moneyBasis: 'contracted' },
      national,
    );
    expect(scale.notes).toEqual([
      'Contract value at signing, not payments',
      "A programme's money is not a measure of need or of wrongdoing.",
    ]);
    expect(scale.reference?.sense).toBe('above');
    expect(indicatorScale(values, { aggregation: 'sum' }, national).notes).toBeUndefined();
  });
});

describe('cited targets (ADR-0057)', () => {
  const target = {
    value: 78,
    label: 'EU-wide 2030 target',
    citation: 'COM(2021) 102',
    url: 'https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX:52021DC0102',
    inForceFrom: 2030,
  };
  const employment = {
    direction: 'higher-is-better' as const,
    aggregation: 'none' as const,
    reference: target,
  };
  const rates = [60, 65, 69, 72, 75, 79, 81, 84];
  const red = RATING.slice(0, 7) as readonly string[];

  it('colours against the cited target instead of the national value, and keeps the national value in words', () => {
    const reference = indicatorReference(
      rates,
      employment,
      { value: 69, label: 'Testland' },
      '2025',
    );
    expect(reference?.value).toBe(78);
    expect(reference?.heading).toBe('EU-wide 2030 target');
    expect(reference?.cited).toEqual({
      label: 'EU-wide 2030 target',
      citation: 'COM(2021) 102',
      url: target.url,
      inForceFrom: 2030,
      ahead: true,
      national: { value: 69, label: 'Testland' },
    });
    const format = (v: number) => `${v} %`;
    expect(comparisonWithValue('worse', reference!, format)).toBe(
      'Below the EU-wide 2030 target (78 %), shown for comparison',
    );
    expect(citedNationalText(reference!, format)).toBe('Testland: 69 %');
    expect(citedAheadText(reference!)).toBe(
      'Applies from 2030; short of it is shown in orange, not red.',
    );
  });

  it('draws the short side in amber and orange, never red, before the target is in force', () => {
    const scale = indicatorScale(rates, employment, { value: 69, label: 'Testland' }, '2025');
    const worse = scale.classes.filter((c) => c.verdict === 'worse');
    expect(worse.length).toBeGreaterThan(0);
    expect(worse.length).toBeLessThanOrEqual(3);
    for (const c of worse) {
      expect(red).not.toContain(c.color);
      expect(RATING as readonly string[]).toContain(c.color);
    }
    expect(red).not.toContain(scale.colorFor(60));
    expect(aheadArm(3)).toEqual([RATING[9], RATING[8], RATING[7]]);
    expect(referenceVerdictClass('worse', scale.reference!)).toBe('lx-verdict-lower');
    expect(referenceVerdictClass('better', scale.reference!)).toBe('lx-verdict-better');
  });

  it('draws it red once the target is in force, and when the period has no year', () => {
    for (const period of ['2030', undefined]) {
      const scale = indicatorScale(rates, employment, { value: 69, label: 'Testland' }, period);
      expect(scale.reference?.cited?.ahead).toBe(false);
      expect(red).toContain(scale.colorFor(60));
      expect(citedAheadText(scale.reference!)).toBeNull();
      expect(referenceVerdictClass('worse', scale.reference!)).toBe('lx-verdict-worse');
    }
  });

  it('says above or below the target whatever the better side is, and leaves a total or no direction alone', () => {
    const neet = {
      direction: 'lower-is-better' as const,
      aggregation: 'none' as const,
      reference: { ...target, value: 9 },
    };
    const reference = indicatorReference(
      [5, 12, 19],
      neet,
      { value: undefined, label: 'Testland' },
      '2024',
    )!;
    expect(comparisonText('better', reference)).toBe('Below the EU-wide 2030 target');
    expect(comparisonText('worse', reference)).toBe('Above the EU-wide 2030 target');
    expect(comparisonText('same', reference)).toBe('At the EU-wide 2030 target');
    expect(reference.cited?.national).toBeUndefined();
    expect(citedNationalText(reference, String)).toBeNull();
    // Without a direction or on a total the publisher refuses a reference; the web app ignores one all the same.
    expect(
      indicatorReference(rates, { aggregation: 'none', reference: target }, national)?.value,
    ).toBe(50);
    expect(
      indicatorReference(
        rates,
        { direction: 'higher-is-better', aggregation: 'sum', reference: target },
        national,
      )?.cited,
    ).toBeUndefined();
  });

  it('never compares a sensitive indicator with a target', () => {
    expect(
      indicatorReference(rates, { ...employment, sensitivity: 'civic' }, national),
    ).toBeUndefined();
  });

  it('reads the year of a period id', () => {
    expect(periodYear('2023')).toBe(2023);
    expect(periodYear('2023-Q4')).toBe(2023);
    expect(periodYear('latest')).toBeUndefined();
    expect(periodYear(undefined)).toBeUndefined();
  });
});

describe('quantileScale', () => {
  it('maps low values to light and high values to dark steps', () => {
    const scale = quantileScale([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14]);
    expect(scale.colorFor(1)).toBe(SEQUENTIAL[0]);
    expect(scale.colorFor(14)).toBe(SEQUENTIAL[SEQUENTIAL.length - 1]);
    expect(scale.colorFor(undefined)).toBe(CHART_INK.noData);
  });

  it('handles empty input', () => {
    expect(quantileScale([]).classes).toEqual([]);
  });

  it('spreads the classes over another ramp when given one', () => {
    const scale = quantileScale([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 5, SEQUENTIAL_NEUTRAL);
    expect(scale.classes.length).toBe(5);
    expect(scale.colorFor(1)).toBe(SEQUENTIAL_NEUTRAL[0]);
    expect(scale.colorFor(10)).toBe(SEQUENTIAL_NEUTRAL.at(-1));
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

  it('colours a total of something bad red above and green below, in higher/lower words (ADR-0097)', () => {
    const divorces = { aggregation: 'sum', direction: 'lower-is-better' } as const;
    const scale = indicatorScale([10, 20, 30, 40, 50], divorces, {
      value: undefined,
      label: 'Country',
    });
    expect(scale.reference?.sense).toBe('burden');
    expect(scale.colorFor(30)).toBe(RATING_SAME);
    expect(scale.colorFor(50)).toBe(RATING[0]);
    expect(scale.colorFor(10)).toBe(RATING[RATING.length - 1]);
    // A bigger place has more of everything: never "worse", and the legend starts with the highest.
    const reference = scale.reference!;
    const verdict = verdictOf(50, reference.value, reference.direction);
    expect(comparisonText(verdict, reference)).toBe('Higher than the average');
    expect(verdictIcon(verdict, reference.sense)).toBe('arrow_upward');
    expect(referenceVerdictClass(verdict, reference)).toBe('lx-verdict-worse');
    expect(verdictClass('worse', 'burden')).toBe('lx-verdict-better');
    expect(scale.classes[0].to).toBe(50);
    // Per inhabitant the size is out of it: better or worse again.
    expect(comparisonSense({ ...divorces, aggregation: 'none' })).toBe('better');
    expect(comparisonSense({ aggregation: 'sum' })).toBe('above');
  });
});
