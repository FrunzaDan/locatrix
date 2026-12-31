import { IndicatorOption } from '../../../interfaces/catalog';
import { DISTANCE_DATASETS, DISTANCE_EXAMPLES } from '../../../testing/test-distance';
import { parseDistance } from '../distance-url-state';
import {
  availableDistanceExamples,
  distanceTemplateParams,
  shownDistanceExample,
} from './distance-templates';

const OPTIONS: IndicatorOption[] = DISTANCE_DATASETS.flatMap((dataset) =>
  dataset.indicators.map((indicator) => ({
    key: `${dataset.id}/${indicator.id}`,
    ref: { datasetId: dataset.id, indicatorId: indicator.id },
    dataset,
    indicator,
  })),
);
const [people, rate] = DISTANCE_EXAMPLES;
const stateOf = (extra: object = {}) =>
  parseDistance({
    ...(Object.fromEntries(
      Object.entries(distanceTemplateParams(people)).filter(([, v]) => v !== null),
    ) as object),
    ...extra,
  });

describe('Distance examples (ADR-0146)', () => {
  it('hides an example whose indicator or a period of it is not there, and all without a level', () => {
    const examples = [
      ...DISTANCE_EXAMPLES,
      { ...people, id: 'no-period', from: '1990' },
      { ...people, id: 'no-figure', indicator: { datasetId: 'xx-none', indicatorId: 'x' } },
    ];
    expect(availableDistanceExamples(examples, OPTIONS, 'lau').map((t) => t.id)).toEqual([
      'people',
      'rate',
    ]);
    expect(availableDistanceExamples(examples, OPTIONS, null)).toEqual([]);
  });

  it('sets every key of the tab: what the example leaves out is cleared', () => {
    expect(distanceTemplateParams(rate)).toEqual({
      diind: 'xx-rate/rate',
      diperiod: '2020',
      difrom: null,
      dishow: null,
      dicity: null,
      ditowns: null,
    });
  });

  it('marks the exact view, and leads back once the reader picks a city, the towns or the values', () => {
    const examples = availableDistanceExamples(DISTANCE_EXAMPLES, OPTIONS, 'lau');
    expect(shownDistanceExample(examples, stateOf())).toMatchObject({
      activeId: 'people',
      back: null,
    });
    for (const change of [{ dicity: '1' }, { ditowns: '1' }, { dishow: undefined }]) {
      const shown = shownDistanceExample(examples, stateOf(change))!;
      expect(shown.template.id).toBe('people');
      expect(shown.activeId).toBeNull();
      expect(shown.back).toEqual(distanceTemplateParams(people));
    }
    expect(shownDistanceExample(examples, parseDistance({ diind: 'a/b' }))).toBeNull();
  });
});
