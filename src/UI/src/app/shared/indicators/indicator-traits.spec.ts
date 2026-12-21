import { describe, expect, it } from 'vitest';
import { localiseCatalog } from '../../core/data/catalog-text';
import { testCatalog, testDataset } from '../../testing/fake-data-source';
import {
  bandNote,
  compositionSegments,
  isAxisCandidate,
  isBandBound,
  isForbiddenPair,
  mayCombine,
  offeredInPickers,
  traitFormat,
  traitNotes,
  categoryLabel,
  hasBetterSide,
  hasNeutralColours,
  isCategorical,
  isRanked,
  isRate,
  isSensitive,
  justiceCaution,
  moneyBasisNote,
  programmeMoneyCaution,
  partsOf,
  rankDirection,
  sensitivityNote,
} from './indicator-traits';

describe('indicator traits (ADR-0048)', () => {
  const party = {
    categories: [
      { code: 1, label: 'PSD' },
      { code: 2, label: 'Independent' },
    ],
  };

  it('reads sensitivity and category values', () => {
    expect(isSensitive({ sensitivity: 'civic' })).toBe(true);
    expect(isSensitive({})).toBe(false);
    expect(isCategorical(party)).toBe(true);
    expect(isCategorical({ categories: [] })).toBe(false);
    expect(isSensitive(null)).toBe(false);
  });

  it('ranks only plain numbers and colours better/worse only without sensitivity', () => {
    expect(isRanked({ direction: 'higher-is-better' })).toBe(true);
    expect(isRanked({ sensitivity: 'identity' })).toBe(false);
    expect(isRanked(party)).toBe(false);
    expect(isRanked(undefined)).toBe(false);
    expect(hasBetterSide({ direction: 'lower-is-better' })).toBe(true);
    // Crime and justice have a better side (ADR-0098); identity and civic data never, whatever the catalog says.
    expect(hasBetterSide({ direction: 'lower-is-better', sensitivity: 'justice' })).toBe(true);
    expect(hasBetterSide({ direction: 'lower-is-better', sensitivity: 'civic' })).toBe(false);
    expect(hasNeutralColours({ direction: 'lower-is-better', sensitivity: 'justice' })).toBe(false);
    expect(hasNeutralColours({ sensitivity: 'justice' })).toBe(true);
    expect(hasNeutralColours({ sensitivity: 'identity' })).toBe(true);
    expect(hasNeutralColours({ direction: 'lower-is-better' })).toBe(false);
    expect(hasBetterSide({})).toBe(false);
  });

  it('labels a code and finds the parts of a total', () => {
    expect(categoryLabel(party, 2)).toBe('Independent');
    expect(categoryLabel(party, 9)).toBeNull();
    expect(categoryLabel(party, null)).toBeNull();
    expect(categoryLabel({}, 1)).toBeNull();
    const indicators = [
      { id: 'total' },
      { id: 'romanians', partOf: 'total' },
      { id: 'other' },
      { id: 'hungarians', partOf: 'total' },
    ];
    expect(partsOf(indicators, 'total').map((i) => i.id)).toEqual(['romanians', 'hungarians']);
  });

  it('says the fixed note and the money basis', () => {
    expect(sensitivityNote({ sensitivity: 'justice' })).toContain('not how much crime there is');
    expect(sensitivityNote({})).toBeNull();
    expect(moneyBasisNote({ moneyBasis: 'contracted' })).toBe(
      'Contract value at signing, not payments',
    );
    expect(moneyBasisNote(null)).toBeNull();
  });

  it('prints a categorical value as its label everywhere a format is used', () => {
    const format = traitFormat(party, (v) => `${v} lei`);
    expect(format(1)).toBe('PSD');
    expect(format(7)).toBe('7 lei'); // an unknown code is shown as it is, never hidden
    expect(traitFormat({}, (v) => `${v} lei`)(1)).toBe('1 lei');
  });

  it('collects the notes said once per legend, card or CSV', () => {
    expect(traitNotes({})).toEqual([]);
    expect(traitNotes({ sensitivity: 'identity' })).toHaveLength(1);
    expect(traitNotes({ moneyBasis: 'allocated' })).toEqual([
      'Allocated over several years, not paid',
      "A programme's money is not a measure of need or of wrongdoing.",
    ]);
    expect(traitNotes({ sensitivity: 'civic', moneyBasis: 'paid' })).toHaveLength(3);
    expect(traitNotes({ moneyBasis: 'executed' })).toEqual(['Budget execution in the period']);
    expect(traitNotes({ sensitivity: 'justice' })).toEqual([
      'Counts recorded by the police and courts measure their activity, not how much crime there is. Not ranked.',
      'An indictment is not a conviction.',
    ]);
  });

  it('says an indictment is not a conviction with every justice indicator, from its trait only', () => {
    expect(justiceCaution({ sensitivity: 'justice' })).toBe('An indictment is not a conviction.');
    expect(justiceCaution({ sensitivity: 'civic' })).toBeNull();
    expect(justiceCaution({ sensitivity: 'identity' })).toBeNull();
    expect(justiceCaution({})).toBeNull();
    expect(justiceCaution(undefined)).toBeNull();
  });

  it("says a programme's money is not a measure of need for allocated, contracted and paid money only", () => {
    const text = "A programme's money is not a measure of need or of wrongdoing.";
    expect(programmeMoneyCaution({ moneyBasis: 'allocated' })).toBe(text);
    expect(programmeMoneyCaution({ moneyBasis: 'contracted' })).toBe(text);
    expect(programmeMoneyCaution({ moneyBasis: 'paid' })).toBe(text);
    expect(programmeMoneyCaution({ moneyBasis: 'executed' })).toBeNull();
    expect(programmeMoneyCaution({ sensitivity: 'justice' })).toBeNull();
    expect(programmeMoneyCaution(null)).toBeNull();
  });

  it('never pairs justice with civic data, and never puts a category on an axis', () => {
    const justice = { sensitivity: 'justice' as const };
    const civic = { sensitivity: 'civic' as const };
    expect(isForbiddenPair(justice, civic)).toBe(true);
    expect(isForbiddenPair(civic, justice)).toBe(true);
    expect(isForbiddenPair(justice, justice)).toBe(false);
    expect(isForbiddenPair(justice, {})).toBe(false);
    expect(isForbiddenPair(civic, { sensitivity: 'identity' })).toBe(false);
    expect(isForbiddenPair(justice, { sensitivity: 'identity' })).toBe(true);
    expect(isForbiddenPair({ sensitivity: 'identity' }, justice)).toBe(true);
    expect(mayCombine([{}, { sensitivity: 'identity' }, justice])).toBe(false);
    expect(mayCombine([{}, justice, civic])).toBe(false);
    expect(mayCombine([{}, justice, {}])).toBe(true);
    expect(mayCombine([])).toBe(true);
    expect(isAxisCandidate(party)).toBe(false);
    expect(isAxisCandidate(civic)).toBe(true);
    expect(isAxisCandidate(undefined)).toBe(false);
  });

  it('keeps the bounds of a band out of pickers, not the central indicator', () => {
    const indicators = [
      { id: 'p50', band: { low: 'p10', high: 'p90', label: '10th–90th percentile of the models' } },
      { id: 'p10' },
      { id: 'p90' },
      { id: 'other' },
    ];
    expect(isBandBound(indicators, 'p10')).toBe(true);
    expect(isBandBound(indicators, 'p50')).toBe(false);
    const dataset = { indicators };
    expect(offeredInPickers({ dataset, indicator: { id: 'p90' } })).toBe(false);
    expect(offeredInPickers({ dataset, indicator: { id: 'p50' } })).toBe(true);
    expect(offeredInPickers({ dataset, indicator: { id: 'other' } })).toBe(true);
    expect(bandNote({ label: '10th–90th percentile of the models' })).toBe(
      'Shaded band: 10th–90th percentile of the models',
    );
  });

  it('lays out a full bar of every part, shares of the source total, none singled out', () => {
    const segments = compositionSegments(
      [
        { id: 'a', label: 'A', value: 60 },
        { id: 'b', label: 'B', value: 30 },
        { id: 'none', label: 'Not declared', value: null },
        { id: 'c', label: 'C', value: 10 },
      ],
      200,
    );
    expect(segments.map((s) => s.id)).toEqual(['a', 'b', 'none', 'c']);
    // Widths fill the bar (the parts drawn sum to 100 %); shares are of the source's total.
    expect(segments.map((s) => s.width)).toEqual([60, 30, 0, 10]);
    expect(segments.map((s) => s.start)).toEqual([0, 60, 90, 90]);
    expect(segments.map((s) => s.share)).toEqual([30, 15, null, 5]);
    expect(compositionSegments([{ id: 'a', label: 'A', value: 5 }], null)[0].share).toBeNull();
    expect(compositionSegments([{ id: 'a', label: 'A', value: 0 }], 10)[0].width).toBe(0);
  });

  it('ranks a rate by its better side and a total always from the highest (ADR-0097)', () => {
    expect(rankDirection({ direction: 'lower-is-better', aggregation: 'none' })).toBe(
      'lower-is-better',
    );
    expect(rankDirection({ direction: 'lower-is-better', aggregation: 'sum' })).toBeUndefined();
    expect(rankDirection(undefined)).toBeUndefined();
  });

  it('knows a rate or share by its unit', () => {
    expect(isRate({ unit: '%' })).toBe(true);
    expect(isRate({ unit: 'lei per inhabitant' })).toBe(true);
    expect(isRate({ unit: 'per 1,000 inhabitants' })).toBe(true);
    expect(isRate({ unit: 'persons/km²' })).toBe(true);
    expect(isRate({ unit: 'persons' })).toBe(false);
  });

  it('knows a rate by its published unit in a translated catalog, so both languages pick alike', () => {
    const income = { ...testDataset().indicators[0], unit: 'lei per inhabitant' };
    const ro = localiseCatalog(testCatalog([testDataset({ indicators: [income] })]), {
      'lei per inhabitant': 'lei pe locuitor',
    });
    const translated = ro.datasets[0].indicators[0];
    expect(translated.unit).toBe('lei pe locuitor');
    expect(isRate(translated)).toBe(true);
  });
});
