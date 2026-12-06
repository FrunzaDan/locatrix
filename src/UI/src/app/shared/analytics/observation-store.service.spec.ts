import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { provideFakeData } from '../../testing/fake-data-source';
import { PerYearDataSource } from '../../testing/per-year-data';
import { LocatrixDataSource } from '../../core/data/data-source.service';
import { ObservationStore } from './observation-store.service';

describe('ObservationStore with a dataset published per year', () => {
  let source: PerYearDataSource;
  let store: ObservationStore;

  beforeEach(() => {
    source = new PerYearDataSource();
    TestBed.configureTestingModule({
      providers: [...provideFakeData(), { provide: LocatrixDataSource, useValue: source }],
    });
    store = TestBed.inject(ObservationStore);
  });

  it('lists periods per level from the manifest without loading a year', async () => {
    const outline = await firstValueFrom(store.outline('xx-population'));
    expect(outline.perYear).toBe(true);
    expect(outline.periods('population', 'nuts3', new Set())).toEqual(['2022', '2023', '2024']);
    expect(outline.periods('population', 'lau', new Set())).toEqual([]);
    expect(source.fetchedYears).toEqual([]);
  });

  it('loads only the years asked for, and knows which it holds', async () => {
    const index = await firstValueFrom(store.years('xx-population', ['2023']));
    expect(source.fetchedYears).toEqual(['2023']);
    expect(index.value('population', 'XX1', '2023')).toBe(95);
    expect(index.holds('2023')).toBe(true);
    expect(index.holds('2024')).toBe(false);
  });

  it('holds a year the dataset does not have, empty', async () => {
    const index = await firstValueFrom(store.years('xx-population', ['1999']));
    expect(source.fetchedYears).toEqual([]);
    expect(index.holds('1999')).toBe(true);
    expect(index.valuesAt('population', '1999').size).toBe(0);
  });

  it('loads the years of a place’s latest values in one go', async () => {
    const north = await firstValueFrom(store.forPlace('xx-population', 'XX1', 'nuts3'));
    expect(north.series('population', 'XX1').at(-1)).toEqual({ period: '2023', value: 95 });
    expect(source.fetchedYears).toEqual(['2023']);

    source.fetchedYears.length = 0;
    const south = await firstValueFrom(store.forPlace('xx-population', 'XX2', 'nuts3', ['2022']));
    expect(south.series('population', 'XX2').at(-1)).toEqual({ period: '2024', value: 200 });
    expect(south.value('population', 'XX2', '2022')).toBe(190);
    expect(source.fetchedYears).toEqual(['2022', '2024']);
  });
});

describe('ObservationStore with a dataset published as one file', () => {
  it('loads it whole whatever years are asked for', async () => {
    TestBed.configureTestingModule({ providers: provideFakeData() });
    const store = TestBed.inject(ObservationStore);
    const outline = await firstValueFrom(store.outline('xx-population'));
    expect(outline.perYear).toBe(false);
    const index = await firstValueFrom(store.years('xx-population', ['1999']));
    expect(index.holds('2024')).toBe(true);
    expect(index.value('population', 'XX1', '2024')).toBe(100);
  });
});
