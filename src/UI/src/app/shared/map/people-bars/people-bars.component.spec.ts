import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { map, Observable, of, throwError } from 'rxjs';
import { LocatrixDataSource } from '../../../core/data/data-source.service';
import { CatalogStore } from '../../../core/stores/catalog-store.service';
import { GeographyStore } from '../../../core/stores/geography-store.service';
import { Catalog, DatasetInfo, IndicatorConcept } from '../../../interfaces/catalog';
import { ObservationRow, ObservationsArtifact } from '../../../interfaces/observations';
import { FakeDataSource, provideFakeData, testDataset } from '../../../testing/fake-data-source';
import type { ViewedValues } from '../../analytics/value-view';
import { quantileScale } from '../../colour/color-scale';
import { PeopleBarsComponent } from './people-bars.component';

const INDICATOR = testDataset().indicators[0];

function people(id: string, concept: IndicatorConcept, periods: string[]): DatasetInfo {
  return testDataset({ id, periods, indicators: [{ ...INDICATOR, id: 'people', concept }] });
}

/** Testland with the people registered in 2020, 2023 and 2024: North 100, South 300 (301 in 2024). */
class Registered extends FakeDataSource {
  readonly asked: string[] = [];
  failing = false;

  override catalog(): Observable<Catalog> {
    return super.catalog().pipe(
      map((base) => ({
        ...base,
        datasets: [
          testDataset({ id: 'xx-shops', indicators: [{ ...INDICATOR, id: 'shops' }] }),
          people('xx-registered', 'population.domicile', ['2020', '2023', '2024']),
        ],
      })),
    );
  }

  override observations(datasetId: string): Observable<ObservationsArtifact> {
    this.asked.push(datasetId);
    if (this.failing) {
      return throwError(() => new Error('no file'));
    }
    const rows = ['2020', '2023', '2024'].flatMap((year): ObservationRow[] => [
      ['people', 'XX1', year, 100],
      ['people', 'XX2', year, year === '2024' ? 301 : 300],
    ]);
    return of({
      datasetId,
      version: 'test',
      columns: ['indicator', 'geo', 'period', 'value'],
      rows,
    });
  }
}

function viewed(
  values: Record<string, number>,
  view: ViewedValues['view'] = { kind: 'published' },
): ViewedValues {
  return {
    view,
    values: () => new Map(Object.entries(values)),
    flag: () => null,
  } as unknown as ViewedValues;
}

async function setup(source = new Registered()) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      ...provideFakeData(),
      { provide: LocatrixDataSource, useValue: source },
    ],
  });
  // The stores load before a page draws a map.
  TestBed.inject(GeographyStore).entities();
  const catalog = TestBed.inject(CatalogStore);
  await vi.waitFor(() => expect(catalog.datasets().length).toBe(2));
  const fixture = TestBed.createComponent(PeopleBarsComponent);
  const shops = catalog.datasets()[0];
  const set = async (inputs: Record<string, unknown>) => {
    for (const [key, value] of Object.entries(inputs)) {
      fixture.componentRef.setInput(key, value);
    }
    await fixture.whenStable();
  };
  await set({
    scale: quantileScale([0, 5], 2),
    viewed: viewed({ XX1: 0, XX2: 5 }),
    option: { dataset: shops, indicator: shops.indicators[0] },
    level: 'nuts3',
    period: '2023',
    placeIds: new Set(['XX1', 'XX2']),
    places: 'regions',
    format: (v: number) => `${v} shops`,
  });
  const el = fixture.nativeElement as HTMLElement;
  const text = (selector: string) =>
    [...el.querySelectorAll(selector)].map((e) => e.textContent!.replace(/\s+/g, ' ').trim());
  const widths = (bar: string) =>
    [...el.querySelectorAll<HTMLElement>(`[data-people-bar="${bar}"] .piece`)].map((p) =>
      parseFloat(p.style.width),
    );
  return { fixture, el, set, text, widths, source };
}

describe('PeopleBarsComponent', () => {
  it('draws both bars in full, and says whom it counts, when, and where they differ most', async () => {
    const { text, widths } = await setup();
    expect(text('figcaption')).toEqual(['Regions and people in each colour']);
    expect(text('.name')).toEqual(['Regions', 'People registered, 2023']);
    expect(widths('places')).toEqual([50, 50]);
    expect(widths('people')).toEqual([25, 75]);
    expect(text('.summary')[0]).toMatch(
      /^In 50\.0 ?% of regions the value is 0 shops; 25\.0 ?% of the people are registered there\.$/,
    );
    expect(text('.note')).toEqual([]);
  });

  it('opens the figures as a table, with the totals and what they cannot say', async () => {
    const { el, text, fixture } = await setup();
    const button = el.querySelector('button')!;
    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(el.querySelector('table')).toBeNull();
    button.click();
    await fixture.whenStable();
    expect(button.getAttribute('aria-expanded')).toBe('true');
    expect(el.querySelector(`#${button.getAttribute('aria-controls')} table`)).not.toBeNull();
    expect(text('tbody tr')[1]).toMatch(/^5 shops 1 50\.0 ?% 300 75\.0 ?%$/);
    expect(text('tfoot tr')).toEqual(['Total 2400']);
    expect(text('.details p').join(' ')).toContain('nothing about any one person');
  });

  it('says how many people are in the places without a value', async () => {
    const { set, text, widths } = await setup();
    await set({ viewed: viewed({ XX1: 0 }) });
    expect(widths('people')).toEqual([25, 75]);
    expect(text('.summary')[0]).toMatch(
      /No data in 50\.0 ?% of regions, with 75\.0 ?% of the people/,
    );
  });

  it('says a change as a change, with its sign, never as "the value"', async () => {
    const { set, text } = await setup();
    const days = (v: number) => `${v.toFixed(1)} days`;
    await set({
      scale: quantileScale([-6.5, 2], 2),
      viewed: viewed({ XX1: -6.5, XX2: 2 }, { kind: 'difference', from: '2010' }),
      format: days,
    });
    expect(text('.summary')[0]).toMatch(
      /^In 50\.0 ?% of regions the change from 2010 to 2023 is −6\.5 days; 25\.0 ?% of the people are registered there\.$/,
    );
    // Two places of one colour: the lowest and the highest change, with the unit once.
    await set({
      scale: quantileScale([-24.1, -6.5, 2, 3], 2),
      placeIds: new Set(['XX1', 'XX2', 'XX9']),
      viewed: viewed({ XX1: -24.1, XX9: -6.5, XX2: 2 }, { kind: 'change', from: '2010' }),
    });
    expect(text('.summary')[0]).toContain(
      'the change from 2010 to 2023 is between −24.1 and −6.5 days;',
    );
    expect(text('.summary')[0]).not.toContain('the value');
  });

  it('says how many places are in the coverage gap, in the words of its flag', async () => {
    const { set, text } = await setup();
    await set({
      scale: {
        ...quantileScale([5], 1),
        gap: { ids: new Set(['XX1']), label: 'none mapped' },
      },
    });
    expect(text('.summary')[0]).toMatch(
      /None mapped: 50\.0 ?% of regions, with 25\.0 ?% of the people\.$/,
    );
  });

  it('says when the people are of another year than the map', async () => {
    const { set, text } = await setup();
    await set({ period: '2010' });
    expect(text('.name')[1]).toBe('People registered, 2020');
    expect(text('.note')).toEqual([
      'The map shows 2010. The nearest population figures are from 2020.',
    ]);
  });

  it('keeps the last figures while the next period loads', async () => {
    const { set, el, widths } = await setup();
    await set({ viewed: null, period: '2024' });
    expect(widths('places')).toEqual([50, 50]);
    expect(el.querySelector('figure')!.getAttribute('aria-busy')).toBe('true');
    await set({ viewed: viewed({ XX1: 5, XX2: 5 }) });
    expect(el.querySelector('figure')!.getAttribute('aria-busy')).toBe('false');
    expect(widths('places')).toEqual([100]);
  });

  it('keeps the population it has while the periods play', async () => {
    const { set, text } = await setup();
    await set({ playing: true });
    await set({ period: '2024' });
    expect(text('.name')[1]).toBe('People registered, 2023');
    expect(text('.note')).toEqual(['While the periods play, the people stay those of 2023.']);
    await set({ playing: false });
    expect(text('.name')[1]).toBe('People registered, 2024');
    expect(text('.note')).toEqual([]);
  });

  it('shows nothing at a level without a population, and says when the file fails', async () => {
    const { set, el } = await setup();
    await set({ level: 'lau' });
    expect(el.querySelector('figure')).toBeNull();
    expect(el.textContent!.trim()).toBe('');

    TestBed.resetTestingModule();
    const failing = new Registered();
    failing.failing = true;
    const other = await setup(failing);
    expect(other.text('.failed')[0]).toContain('could not be loaded');
  });
});
