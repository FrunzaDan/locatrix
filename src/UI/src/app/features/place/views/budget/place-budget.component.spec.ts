import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Observable, of, throwError } from 'rxjs';
import { LocatrixDataSource } from '../../../../core/data/data-source.service';
import { ContentFigure, CountryContentArtifact } from '../../../../interfaces/content';
import { GeoEntity } from '../../../../interfaces/geography';
import { ObservationRow, ObservationsArtifact } from '../../../../interfaces/observations';
import { PlaceArtifact, PlacePeers } from '../../../../interfaces/place';
import {
  FakeDataSource,
  provideFakeData,
  TEST_CONTENT,
  testCatalog,
  testDataset,
} from '../../../../testing/fake-data-source';
import { PlaceBudgetComponent } from './place-budget.component';

const NORTH: GeoEntity = { id: 'XX1', countryCode: 'XX', name: 'North', level: 'nuts3' };
const YEARS = ['2023', '2024', '2025'];
const IDS = ['total', 'roads', 'school', 'health'];

const ref = (indicatorId: string, datasetId = 'xx-budget') => ({ datasetId, indicatorId });
const PEOPLE = [ref('population', 'xx-population')];
const part = (id: string, label: string): ContentFigure => ({
  id,
  group: 'part',
  refs: [ref(id)],
  label: { en: label },
});
const CONTENT: CountryContentArtifact = {
  ...TEST_CONTENT,
  views: [
    {
      id: 'budget',
      texts: {
        'who-pays': { en: 'The state pays the teachers.' },
        'budgets-XX2': { en: 'The city and its districts, added together.' },
        'compare-nuts3': { en: 'Compare with the other regions' },
        'others-nuts3': { en: 'Other regions' },
      },
      figures: [
        { id: 'total', refs: [ref('total')], from: 2023 },
        { id: 'population', group: 'population', refs: PEOPLE },
        part('roads', 'Roads'),
        part('school', 'Education'),
        part('health', 'Health'),
        { id: 'size-0', group: 'size', refs: PEOPLE, from: 0, to: 149 },
        { id: 'size-150', group: 'size', refs: PEOPLE, from: 150 },
      ],
    },
  ],
};
const CATALOG = testCatalog([
  testDataset({ periods: YEARS }),
  testDataset({
    id: 'xx-budget',
    title: 'Local budgets',
    periods: YEARS,
    indicators: IDS.map((id) => ({
      id,
      name: id,
      unit: 'crowns',
      aggregation: 'sum',
      decimals: 0,
      derivedLevels: [],
    })),
    flags: [{ code: 'p', label: 'provisional', count: 1 }],
  }),
]);

type Budget = Readonly<Record<string, readonly (number | null)[]>>;
const BUDGET: Budget = {
  total: [100, 200, 700],
  roads: [40, 60, 400],
  school: [30, 70, 100],
  health: [0, 0, 0],
};
const placeFile = (budget: Budget = BUDGET, peers: PlacePeers = { count: 2 }, flagged = false) =>
  ({
    peers,
    datasets: [
      {
        id: 'xx-budget',
        periods: YEARS,
        indicators: Object.entries(budget).map(([id, values]) => ({
          id,
          values,
          ...(flagged && id === 'total' ? { flags: [null, null, 'p'] } : {}),
        })),
      },
      {
        id: 'xx-population',
        periods: YEARS,
        indicators: [{ id: 'population', values: [100, 100, 100] }],
      },
    ],
  }) as unknown as PlaceArtifact;

class BudgetData extends FakeDataSource {
  readonly asked = new Set<string>();
  fails = false;

  constructor(private readonly southPeople = 120) {
    super(CATALOG);
  }
  override content(): Observable<CountryContentArtifact> {
    return of(CONTENT);
  }
  override observations(datasetId: string): Observable<ObservationsArtifact> {
    this.asked.add(datasetId);
    if (this.fails) {
      return throwError(() => new Error('offline'));
    }
    const south: readonly ObservationRow[] = [
      ['total', 'XX2', '2025', 1000],
      ['roads', 'XX2', '2025', 200],
      ['school', 'XX2', '2025', 300],
      ['health', 'XX2', '2025', 500],
    ];
    return of({
      datasetId,
      version: 'test',
      columns: ['indicator', 'geo', 'period', 'value'],
      rows:
        datasetId === 'xx-budget'
          ? south
          : [
              ['population', 'XX1', '2025', 100],
              ['population', 'XX2', '2025', this.southPeople],
            ],
    });
  }
}

async function render(file: PlaceArtifact = placeFile(), source = new BudgetData()) {
  TestBed.configureTestingModule({
    imports: [PlaceBudgetComponent],
    providers: [
      ...provideFakeData(CATALOG),
      provideRouter([]),
      { provide: LocatrixDataSource, useValue: source },
    ],
  });
  const fixture = TestBed.createComponent(PlaceBudgetComponent);
  fixture.componentRef.setInput('place', NORTH);
  fixture.componentRef.setInput('file', file);
  await settle(fixture);
  return { el: fixture.nativeElement as HTMLElement, fixture, source };
}
async function settle(fixture: ComponentFixture<unknown>) {
  for (let i = 0; i < 3; i++) {
    await fixture.whenStable();
    fixture.detectChanges();
  }
}
const text = (el: Element | null | undefined) => el?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
const by = (el: HTMLElement, id: string) => [...el.querySelectorAll(`[data-testid="${id}"]`)];
const button = (el: HTMLElement) => by(el, 'budget-compare')[0] as HTMLButtonElement;

describe('PlaceBudgetComponent', () => {
  it('says which budgets a place with several of them adds up, and only there', async () => {
    const { el, fixture } = await render();
    expect(el.textContent).not.toContain('The city and its districts');
    fixture.componentRef.setInput('place', { ...NORTH, id: 'XX2', name: 'South' });
    await settle(fixture);
    expect(el.textContent).toContain('The city and its districts, added together.');
  });

  it('says how many of a hundred go where, with the amounts, the years and the source', async () => {
    const { el, source } = await render();
    expect(text(by(el, 'budget-intro')[0])).toBe(
      'How every 100 crowns spent from the local budget in 2023, 2024 and 2025 were split.',
    );
    expect(by(el, 'budget-part').map(text)).toEqual([
      'Roads 50 crowns500 crowns',
      'Education 20 crowns200 crowns',
    ]);
    expect(text(by(el, 'budget-rest')[0])).toBe('Everything else30 crowns300 crowns');
    expect(text(by(el, 'budget-total')[0])).toBe(
      'Spent in 2023, 2024 and 2025: 1,000 crowns. That is 3 crowns a year for each person registered here.',
    );
    expect(text(el)).toContain('The source has 0 for: health.');
    expect(text(el)).toContain('The state pays the teachers.');
    expect(el.querySelectorAll('lx-source-chip')).toHaveLength(2);
    // Nothing beyond the place's own file until the comparison is asked for.
    expect([...source.asked]).toEqual([]);
  });

  it('names a year whose total is withheld, and counts the others', async () => {
    const { el } = await render(placeFile({ ...BUDGET, total: [100, null, 700] }));
    expect(text(by(el, 'budget-intro')[0])).toContain('in 2023 and 2025 were split');
    expect(text(by(el, 'budget-left-out')[0])).toContain('2024 is not counted: the total');
  });

  it('shows no parts without any total, and says why', async () => {
    const { el } = await render(placeFile({ ...BUDGET, total: [null, null, null] }));
    expect(by(el, 'budget-part')).toHaveLength(0);
    expect(text(by(el, 'budget-none')[0])).toBe('We cannot show how this budget is split.');
    expect(by(el, 'budget-left-out')).toHaveLength(3);
    expect(button(el)).toBeUndefined();
  });

  it('shows no parts when an amount below zero makes them more than the total', async () => {
    const { el } = await render(
      placeFile({ total: [10, 10, 10], roads: [8, 8, 8], school: [5, 5, 5], health: [-3, -3, -3] }),
    );
    expect(by(el, 'budget-part')).toHaveLength(0);
    expect(text(by(el, 'budget-none')[0])).toContain('an amount below zero');
  });

  it('says the source’s flag of a figure it uses', async () => {
    const { el } = await render(placeFile(BUDGET, { count: 2 }, true));
    expect(text(el)).toContain('p = provisional');
  });

  it('compares on request, with the latest year on both sides, and closes again', async () => {
    const { el, fixture, source } = await render();
    expect(text(button(el))).toBe('Compare with the other regions');
    button(el).click();
    await settle(fixture);
    expect([...source.asked]).toEqual(['xx-budget']);
    expect(text(by(el, 'budget-intro')[0])).toContain('in 2025 were split');
    expect(text(by(el, 'budget-compared')[0])).toContain('Compared with 1 region.');
    expect(by(el, 'budget-part').map(text)).toEqual([
      'Roads 57 crowns400 crownsOther regions: 20 crowns',
      'Education 14 crowns100 crownsOther regions: 30 crowns',
      'Health 0 crowns0 crownsOther regions: 50 crowns',
    ]);
    button(el).click();
    await settle(fixture);
    expect(text(by(el, 'budget-intro')[0])).toContain('2023, 2024 and 2025');
  });

  it('starts another place with its own figures, not with the comparison of the last one', async () => {
    const { el, fixture } = await render();
    button(el).click();
    await settle(fixture);
    expect(by(el, 'budget-compared')).toHaveLength(1);
    fixture.componentRef.setInput('place', { ...NORTH, id: 'XX2', name: 'South' });
    await settle(fixture);
    expect(by(el, 'budget-compared')).toHaveLength(0);
    expect(text(by(el, 'budget-intro')[0])).toContain('2023, 2024 and 2025');
  });

  it('compares only with places in the country’s size where the level has sizes', async () => {
    const band = {
      datasetId: 'xx-population',
      indicatorId: 'population',
      period: '2025',
      index: 1,
      of: 1,
      from: 100,
      to: 500,
      count: 2,
    };
    const same = await render(placeFile(BUDGET, { count: 2, band }));
    button(same.el).click();
    await settle(same.fixture);
    expect([...same.source.asked].sort()).toEqual(['xx-budget', 'xx-population']);
    expect(text(by(same.el, 'budget-compared')[0])).toContain(
      'Compared with 1 region, each with at most 149 people registered.',
    );

    TestBed.resetTestingModule();
    const alone = await render(placeFile(BUDGET, { count: 2, band }), new BudgetData(300));
    button(alone.el).click();
    await settle(alone.fixture);
    expect(by(alone.el, 'budget-compared')).toHaveLength(0);
    expect(text(alone.el)).toContain('No other place is of a similar size.');
    expect(text(by(alone.el, 'budget-intro')[0])).toContain('2023, 2024 and 2025');
  });

  it('says when the comparison does not load, and tries again', async () => {
    const source = new BudgetData();
    source.fails = true;
    const { el, fixture } = await render(placeFile(), source);
    button(el).click();
    await settle(fixture);
    expect(text(el)).toContain('The comparison could not be loaded.');
    expect(text(button(el))).toBe('Try again');
    source.fails = false;
    button(el).click();
    await settle(fixture);
    expect(by(el, 'budget-compared')).toHaveLength(1);
  });
});
