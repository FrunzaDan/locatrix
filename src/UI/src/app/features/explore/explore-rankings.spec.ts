import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { GeographyStore } from '../../core/stores/geography-store.service';
import type { ViewedValues } from '../../shared/analytics/value-view';
import { ObservationStore } from '../../shared/analytics/observation-store.service';
import { testDataset } from '../../testing/fake-data-source';
import { ExploreRankings } from './explore-rankings.service';
import { ExploreSelection } from './explore-selection.service';
import { ExploreValues } from './explore-values.service';

/** Three communes of a county; the change of "B" starts at a small group (ADR-0103), its last value is not one. */
function rankings(computed: boolean) {
  const values = new Map([
    ['A', 5],
    ['B', 90],
    ['C', 2],
  ]);
  const viewed = {
    computed,
    value: (id: string) => values.get(id),
    values: () => values,
    flag: (id: string) =>
      id === 'B' && computed ? { code: 's', label: 'small group', smallGroup: true } : null,
  } as unknown as ViewedValues;
  const dataset = testDataset();
  const places = ['A', 'B', 'C'].map((id) => ({ id, name: id, level: 'lau', parentId: 'XX1' }));
  TestBed.configureTestingModule({
    providers: [
      ExploreRankings,
      { provide: ObservationStore, useValue: { request: () => of(undefined) } },
      {
        provide: GeographyStore,
        useValue: { children: () => places, atLevel: () => places, entity: () => undefined },
      },
      {
        provide: ExploreSelection,
        useValue: {
          option: signal({ dataset, indicator: dataset.indicators[0], key: 'k' }),
          selectedId: signal('XX1'),
          hasUatData: signal(true),
          fineLevel: signal('lau'),
          selectedPeriod: signal('2024'),
          index: { hasValue: () => false },
          outline: { hasValue: () => false },
        },
      },
      {
        provide: ExploreValues,
        useValue: { viewedAt: () => viewed, scaleIndicator: signal(dataset.indicators[0]) },
      },
    ],
  });
  return TestBed.inject(ExploreRankings)
    .uatRows()
    .map((r) => [r.id, r.rank]);
}

describe('ExploreRankings', () => {
  it('ranks in the drill-down table what the main table ranks: no change that starts at a small group', () => {
    expect(rankings(true)).toEqual([
      ['A', 1],
      ['B', null],
      ['C', 2],
    ]);
  });

  it('ranks published values as before', () => {
    expect(rankings(false)).toEqual([
      ['A', 2],
      ['B', 1],
      ['C', 3],
    ]);
  });
});
