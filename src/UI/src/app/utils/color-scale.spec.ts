import { describe, expect, it } from 'vitest';
import { categoryScale, indicatorReference, indicatorScale, sensitiveScale } from './color-scale';
import { CATEGORICAL, CATEGORY_OTHER, CHART_INK, RATING, SEQUENTIAL_NEUTRAL } from './palette';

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
