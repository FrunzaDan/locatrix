import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { IndicatorOption } from '../../../interfaces/catalog';
import { ObservationStore } from '../../../shared/analytics/observation-store.service';
import { FakeDataSource, provideFakeData, testDataset } from '../../../testing/fake-data-source';
import { LocatrixDataSource } from '../../../core/data/data-source.service';
import { compareContext } from './compare-context';

function context(given: {
  selection: string[];
  wanted?: boolean;
  indicator?: Partial<IndicatorOption['indicator']>;
  peers?: number;
}) {
  const source = new FakeDataSource();
  TestBed.configureTestingModule({
    providers: [...provideFakeData(), { provide: LocatrixDataSource, useValue: source }],
  });
  const dataset = testDataset();
  const indicator = { ...dataset.indicators[0], ...given.indicator };
  const option = {
    key: '',
    ref: { datasetId: dataset.id, indicatorId: indicator.id },
    dataset,
    indicator,
  } as IndicatorOption;
  const ids = Array.from({ length: given.peers ?? 2 }, (_, i) => `XX${i + 1}`);
  const observations = TestBed.inject(ObservationStore);
  const index = vi.spyOn(observations, 'index');
  const built = TestBed.runInInjectionContext(() =>
    compareContext({
      option: signal(option),
      selection: signal(given.selection),
      levelOf: (id) => (id === 'XX' ? 'country' : 'nuts3'),
      peers: signal(
        new Map([
          ['country', ['XX']],
          ['nuts3', ids],
        ]),
      ),
      name: (id) => `Place ${id}`,
      observations,
      wanted: signal(given.wanted ?? true),
      plural: () => 'counties',
      max: 6,
    }),
  );
  return { ...built, index };
}

const settle = async (): Promise<void> => {
  TestBed.tick();
  await new Promise((r) => setTimeout(r));
  TestBed.tick();
};

describe('compareContext', () => {
  it('gives the other places of the level, the compared ones and the country left out', async () => {
    const c = context({ selection: ['XX', 'XX1'] });
    c.lines();
    await settle();
    expect(c.level()).toBe('nuts3');
    expect(c.lines().map((l) => l.id)).toEqual(['XX2']);
    expect(c.note()).toContain('the other counties');
  });

  it('reads nothing until asked', async () => {
    const c = context({ selection: ['XX1'], wanted: false });
    c.lines();
    await settle();
    expect(c.index).not.toHaveBeenCalled();
    expect(c.note()).toBeNull();
    expect(c.level()).toBe('nuts3');
  });

  it('is not offered for the country alone, a level of many places, or sensitive data', () => {
    expect(context({ selection: ['XX'] }).level()).toBeNull();
    TestBed.resetTestingModule();
    expect(context({ selection: ['XX1'], peers: 61 }).level()).toBeNull();
    TestBed.resetTestingModule();
    expect(
      context({ selection: ['XX1'], indicator: { sensitivity: 'identity' } }).level(),
    ).toBeNull();
  });
});
