import { TestBed } from '@angular/core/testing';
import { firstValueFrom, toArray } from 'rxjs';
import { LocatrixDataSource } from '../../services/data-source.service';
import { TEST_CONFIG, testDataset } from '../../testing/fake-data-source';
import { PerYearDataSource } from '../../testing/per-year-data';
import { PUBLISHED, ValueView } from '../../utils/value-view';
import { periodPlay, PlayEvent, PlaySubject, samePlaySubject } from './period-play';

describe('periodPlay', () => {
  const source = () => TestBed.inject(LocatrixDataSource) as PerYearDataSource;

  function subject(view: ValueView = PUBLISHED): PlaySubject {
    const dataset = testDataset({ periods: ['2022', '2023', '2024'] });
    return {
      context: {
        subject: { dataset, indicator: dataset.indicators[0], level: 'nuts3', period: '' },
        periods: ['2024', '2023', '2022'],
        content: TEST_CONFIG.countryContent,
        datasets: [dataset],
      },
      view,
      placeIds: new Set(['XX1', 'XX2']),
      countryCode: 'XX',
      countryName: 'Testland',
    };
  }

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [{ provide: LocatrixDataSource, useClass: PerYearDataSource }],
    });
  });

  async function play(range: string[], view?: ValueView): Promise<PlayEvent[]> {
    const prepare = TestBed.runInInjectionContext(() => periodPlay())(subject(view));
    return firstValueFrom(prepare(range).pipe(toArray()));
  }

  it('loads the years one after the other, then gives the frames and one scale over them', async () => {
    const events = await play(['2022', '2023', '2024']);
    expect(events.slice(0, -1)).toEqual([
      { kind: 'loading', loaded: 0, total: 3 },
      { kind: 'loading', loaded: 1, total: 3 },
      { kind: 'loading', loaded: 2, total: 3 },
      { kind: 'loading', loaded: 3, total: 3 },
    ]);
    expect(source().fetchedYears).toEqual(['2022', '2023', '2024']);
    const ready = events.at(-1);
    expect(ready?.kind).toBe('ready');
    if (ready?.kind === 'ready') {
      expect(ready.frames).toEqual(['2022', '2023', '2024']);
      expect(ready.stoppedAt).toBeNull();
      // Every value of every year (North has none in 2024), and the country's value in the last year.
      expect([...(ready.scale?.values ?? [])].sort((a, b) => a - b)).toEqual([
        90, 95, 190, 195, 200,
      ]);
      expect(ready.scale?.reference).toEqual({ value: 300, label: 'Testland in 2024' });
    }
  });

  it('plays nothing in a view that is not offered here', async () => {
    const events = await play(['2022', '2023', '2024'], { kind: 'change', from: '1990' });
    expect(events.at(-1)).toEqual({ kind: 'ready', frames: [], scale: null, stoppedAt: null });
    expect(source().fetchedYears).toEqual([]);
  });

  it('tells subjects apart by what they play, not by the period', () => {
    const a = subject();
    expect(samePlaySubject(a, { ...a, context: { ...a.context } })).toBe(true);
    expect(samePlaySubject(a, { ...a, view: { kind: 'perArea' } })).toBe(false);
    expect(samePlaySubject(a, { ...a, placeIds: new Set() })).toBe(false);
    expect(samePlaySubject(a, null)).toBe(false);
  });
});
