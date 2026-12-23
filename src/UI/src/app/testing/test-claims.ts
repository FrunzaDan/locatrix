import { ContentFigure, ContentText, ContentView } from '../interfaces/content';
import { IndicatorDefinition } from '../interfaces/catalog';
import { PlaceArtifact } from '../interfaces/place';
import { testCatalog, testDataset } from './fake-data-source';

// A made-up country's claims for the specs of `features/place/claims`; the places' numbers are given by each test.

const t = (en: string): ContentText => ({ en });
const refs = (datasetId: string, ...ids: string[]) =>
  ids.map((indicatorId) => ({ datasetId, indicatorId }));

export const CLAIMS_VIEW: ContentView = {
  id: 'claims',
  texts: {
    by: t('Test office'),
    'xx-people': t('Addresses on paper.'),
    'among-nuts3': t('the regions'),
  },
  figures: [
    {
      id: 'halved',
      op: 'halved',
      refs: refs('xx-people', 'people'),
      texts: { claim: t('The population has halved'), cannot: t('Not why.') },
    },
    {
      id: 'growing',
      op: 'growing',
      number: 10,
      refs: refs('xx-people', 'people'),
      texts: { claim: t('The population is growing') },
    },
    {
      id: 'older',
      op: 'more',
      refs: refs('xx-ages', 'old', 'oldest'),
      label: t('aged 65 and over'),
      texts: { claim: t('More old people than children'), where: t('Registered here') },
    },
    {
      id: 'children',
      group: 'older',
      refs: refs('xx-ages', 'children'),
      label: t('aged 0 to 14'),
    },
    {
      id: 'older-census',
      group: 'older',
      refs: refs('xx-census', 'old'),
      texts: { where: t('Living here'), missing: t('The census gives no ages.') },
    },
    { id: 'children-census', group: 'older', refs: refs('xx-census', 'children') },
    {
      id: 'births',
      op: 'fewer',
      number: 10,
      refs: refs('xx-births', 'births'),
      label: t('Births'),
      texts: { claim: t('Fewer births') },
    },
    {
      id: 'leaving',
      op: 'moves',
      number: 10,
      refs: refs('xx-moves', 'left'),
      texts: { claim: t('More people leave') },
    },
    { id: 'came', group: 'leaving', refs: refs('xx-moves', 'came') },
    {
      id: 'papers',
      op: 'below',
      refs: refs('xx-census', 'all'),
      label: t('Living here'),
      texts: { claim: t('Fewer people live here') },
    },
    {
      id: 'papers-registered',
      group: 'papers',
      refs: refs('xx-people', 'people'),
      label: t('Registered here'),
    },
    {
      id: 'smallest',
      op: 'lowest-named',
      refs: refs('xx-people', 'people'),
      label: t('Registered here'),
      texts: { 'claim-nuts3': t('The fewest people') },
    },
    {
      id: 'doctor',
      op: 'zero',
      refs: refs('xx-doctors', 'family'),
      label: t('Family doctors'),
      texts: { claim: t('No doctor') },
    },
    {
      id: 'budget',
      op: 'change',
      number: 10,
      refs: refs('xx-budget', 'spent'),
      label: t('Spending'),
      texts: { claim: t('The budget has grown') },
    },
    {
      id: 'spends-least',
      op: 'low',
      refs: refs('xx-budget', 'spent'),
      label: t('Spending'),
      texts: { 'claim-nuts3': t('Spends the least') },
    },
    {
      id: 'school-below',
      op: 'country',
      refs: refs('xx-exam', 'share'),
      label: t('Passed'),
      texts: { claim: t('Below the country') },
    },
    {
      id: 'school-worst',
      op: 'lowest',
      refs: refs('xx-exam', 'share'),
      label: t('Passed'),
      texts: { claim: t('The worst results'), by: t('Ministry') },
    },
    {
      id: 'poorest',
      op: 'none',
      refs: refs('xx-budget', 'spent'),
      label: t('Spending'),
      texts: {
        claim: t('The poorest place'),
        cannot: t('No income is published.'),
        negative: t('Money came back.'),
      },
    },
  ] satisfies ContentFigure[],
};

const indicator = (id: string, more: Partial<IndicatorDefinition> = {}): IndicatorDefinition => ({
  id,
  name: id,
  unit: 'persons',
  aggregation: 'sum',
  decimals: 0,
  derivedLevels: [],
  ...more,
});
const dataset = (id: string, category: string, indicators: IndicatorDefinition[]) =>
  testDataset({
    id,
    category,
    indicators,
    title: id,
    periods: ['2025', '2026'],
    flags: [
      { code: 's', label: 'small group', count: 1, smallGroup: true },
      { code: 'b', label: 'break', count: 1, seriesBreak: true },
    ],
  });

export const CLAIMS_CATALOG = testCatalog([
  dataset('xx-people', 'people', [indicator('people')]),
  dataset('xx-ages', 'people', [indicator('children'), indicator('old'), indicator('oldest')]),
  dataset('xx-census', 'people', [indicator('all'), indicator('children'), indicator('old')]),
  dataset('xx-births', 'people', [indicator('births')]),
  dataset('xx-moves', 'people', [indicator('left'), indicator('came')]),
  dataset('xx-doctors', 'health', [indicator('family')]),
  dataset('xx-budget', 'money', [indicator('spent', { unit: 'crowns' })]),
  dataset('xx-exam', 'school', [
    indicator('passed', { unit: 'pupils' }),
    indicator('present', { unit: 'pupils' }),
    indicator('share', {
      unit: '%',
      aggregation: 'none',
      decimals: 1,
      direction: 'higher-is-better',
      counts: {
        count: { dataset: 'xx-exam', indicator: 'passed' },
        of: { dataset: 'xx-exam', indicator: 'present' },
        scale: 100,
      },
    }),
  ]),
]);

/** Values by `dataset/indicator` and year; a value with a flag is `[value, code]`. */
export type Numbers = Readonly<
  Record<string, Readonly<Record<number, number | readonly [number, string]>>>
>;

/** A place's file with these values, and the country's share of its latest exam. */
export function claimsFile(numbers: Numbers, countryShare = 79.1): PlaceArtifact {
  const ids = [...new Set(Object.keys(numbers).map((k) => k.split('/')[0]))];
  return {
    id: 'XX1',
    level: 'nuts3',
    datasets: ids.map((id) => {
      const own = Object.entries(numbers).filter(([k]) => k.startsWith(`${id}/`));
      const periods = [...new Set(own.flatMap(([, v]) => Object.keys(v)))].sort();
      return {
        id,
        periods,
        indicators: own.map(([key, values]) => {
          const at = periods.map((p) => values[Number(p)] ?? null);
          return {
            id: key.split('/')[1],
            values: at.map((v) => (Array.isArray(v) ? v[0] : v)),
            flags: at.map((v) => (Array.isArray(v) ? v[1] : null)),
            latest: { period: periods.at(-1), countryValue: countryShare },
          };
        }),
      };
    }),
  } as unknown as PlaceArtifact;
}

/** Every year from `from` to `to`, moving evenly between two counts. */
export function evenly(from: number, start: number, to: number, end: number) {
  return Object.fromEntries(
    Array.from({ length: to - from + 1 }, (_, i) => [
      from + i,
      Math.round(start + ((end - start) * i) / (to - from)),
    ]),
  );
}
