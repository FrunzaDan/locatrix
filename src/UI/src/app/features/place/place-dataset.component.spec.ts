import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { CatalogStore } from '../../core/stores/catalog-store.service';
import { DatasetInfo } from '../../interfaces/catalog';
import { GeoEntity } from '../../interfaces/geography';
import { PlaceLatest } from '../../interfaces/place';
import { provideFakeData, testCatalog, testDataset } from '../../testing/fake-data-source';
import { PlaceDatasetComponent } from './place-dataset.component';
import { PlaceIndicatorRow } from './place-file';
import { AncestorPlace } from './place-sections';
import { datasetView, PlaceViewContext } from './place-row-view';

/** Museums whose records are published (ADR-0083) beside visitors, a plain number. */
const museums: DatasetInfo = testDataset({
  id: 'xx-museums',
  title: 'Museums',
  indicators: [
    {
      id: 'museums',
      name: 'Museums',
      unit: 'count',
      aggregation: 'sum',
      decimals: 0,
      derivedLevels: [],
    },
    {
      id: 'visitors',
      name: 'Visitors',
      unit: 'persons',
      aggregation: 'sum',
      decimals: 0,
      derivedLevels: [],
    },
  ],
  items: {
    path: 'datasets/xx-museums/items/',
    indicators: ['museums'],
    count: 4,
    parts: { museums: ['XX'] },
  },
});
const north: GeoEntity = {
  id: 'XX1',
  countryCode: 'XX',
  level: 'nuts3',
  name: 'North',
  parentId: 'XX',
  codes: [],
};

function row(indicatorId: string, latest: PlaceLatest | undefined): PlaceIndicatorRow {
  return {
    dataset: museums,
    indicator: museums.indicators.find((i) => i.id === indicatorId)!,
    entry: { id: indicatorId, values: latest ? [latest.value] : [null], latest },
    series: latest ? [{ period: latest.period, value: latest.value, flag: null }] : [],
  };
}

function context(): PlaceViewContext {
  return {
    catalog: TestBed.inject(CatalogStore),
    entity: signal(north),
    level: signal('nuts3'),
    levelNoun: signal('regions'),
    place: signal(null),
    isCountry: signal(false),
    countryName: signal('Testland'),
  };
}

function setup() {
  TestBed.configureTestingModule({
    providers: [...provideFakeData(testCatalog([museums])), provideRouter([])],
  });
}

const latest = (value: number): PlaceLatest => ({ period: '2025', value, rank: 1, of: 2 });

describe('place dataset rows: every value opens its details (ADR-0084)', () => {
  it('points each row at its place', () => {
    setup();
    const view = datasetView(context(), {
      dataset: museums,
      rows: [row('museums', latest(3)), row('visitors', latest(900))],
      compositions: [],
      from: null,
    });
    expect(view.rows.map((r) => r.place?.id)).toEqual(['XX1', 'XX1']);
  });

  it('details an ancestor’s value as the ancestor’s on a lower level’s page', () => {
    setup();
    const from: AncestorPlace = { id: 'XX', name: 'Testland', level: 'country' };
    const view = datasetView(context(), {
      dataset: museums,
      rows: [row('museums', latest(7))],
      compositions: [],
      from,
    });
    expect(view.rows[0].place).toEqual(from);
  });

  it('draws a Details button beside every value, and none without a value', async () => {
    setup();
    const view = datasetView(context(), {
      dataset: museums,
      rows: [row('museums', latest(3)), row('visitors', latest(0)), row('visitors', undefined)],
      compositions: [],
      from: null,
    });
    const fixture = TestBed.createComponent(PlaceDatasetComponent);
    fixture.componentRef.setInput('view', view);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const cells = [...el.querySelectorAll('tbody td.num')];
    const button = cells[0].querySelector('[data-testid="value-details"]');
    expect(button?.getAttribute('aria-label')).toBe('Details of 3 count: Museums, North, 2025');
    expect(cells[1].querySelector('[data-testid="value-details"]')).not.toBeNull();
    expect(cells[2].querySelector('[data-testid="value-details"]')).toBeNull();
  });
});
