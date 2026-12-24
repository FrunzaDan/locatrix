import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { Observable, of, throwError } from 'rxjs';
import { LocatrixDataSource } from '../../core/data/data-source.service';
import { GeographyStore } from '../../core/stores/geography-store.service';
import { Catalog, DatasetInfo, IndicatorDefinition } from '../../interfaces/catalog';
import { ItemsArtifact } from '../../interfaces/items';
import {
  FakeDataSource,
  TEST_CONTENT,
  testDataset,
  testOverlay,
} from '../../testing/fake-data-source';
import { placeCatalog } from '../../testing/place-fixture';
import { APP_CONFIG } from '../../core/config/app-config.constants';
import { TEST_CONFIG } from '../../testing/fake-data-source';
import { TEST_KNOWLEDGE } from '../../testing/test-knowledge';
import { COUNT_LAYERS_VIEW } from '../map/count-layers';
import { ValueDetailsData } from './value-details';
import { ValueDetailsDialogComponent } from './value-details-dialog.component';

const count = (over: Partial<IndicatorDefinition>): IndicatorDefinition => ({
  id: 'units',
  name: 'Units',
  unit: 'units',
  aggregation: 'sum',
  decimals: 0,
  derivedLevels: [],
  ...over,
});

/** A register that lists its records (ADR-0083). */
const register: DatasetInfo = testDataset({
  id: 'xx-register',
  title: 'Register of units',
  indicators: [count({ id: 'listed', name: 'Listed units' })],
  items: {
    path: 'datasets/xx-register/items/',
    indicators: ['listed'],
    count: 3,
    parts: { listed: ['XX'] },
  },
});
/** Statistics that give only totals: one count with a related register, one with none, one with its table. */
const totals: DatasetInfo = testDataset({
  id: 'xx-totals',
  title: 'Units by region',
  indicators: [
    count({
      id: 'units',
      listing: { related: { dataset: 'xx-register', indicator: 'listed' } },
      table: { code: 'TUR101C', url: 'https://stats.example/TUR101C' },
    }),
    count({
      id: 'beds',
      name: 'Beds',
      listing: {},
      table: { code: 'TUR102C', url: 'https://stats.example/TUR102C' },
    }),
  ],
});

const FILE: ItemsArtifact = {
  schemaVersion: 5,
  datasetId: 'xx-register',
  version: '20260101-abcdef12',
  attribution: 'Source: Test office',
  sources: [],
  contents: [],
  disclaimer: 'Test data.',
  entries: [
    {
      indicator: 'listed',
      place: 'XX1',
      period: '2025',
      items: [{ name: 'Hotel Nord' }, { name: 'Pensiunea Sud' }],
    },
    { indicator: 'listed', place: 'XX2', period: '2025', items: [{ name: 'Cabana' }] },
  ],
};

class ItemsSource extends FakeDataSource {
  override items(datasetId: string): Observable<ItemsArtifact> {
    return datasetId === FILE.datasetId ? of(FILE) : throwError(() => new Error('none'));
  }
}

function catalog(): Catalog {
  const base = placeCatalog();
  return { ...base, datasets: [...base.datasets, register, totals] };
}

async function open(data: ValueDetailsData, source = new ItemsSource(catalog())) {
  TestBed.configureTestingModule({
    imports: [ValueDetailsDialogComponent],
    providers: [
      { provide: APP_CONFIG, useValue: TEST_CONFIG },
      { provide: LocatrixDataSource, useValue: source },
      provideRouter([{ path: '**', children: [] }]),
      { provide: DIALOG_DATA, useValue: data },
      { provide: DialogRef, useValue: { close: vi.fn() } },
    ],
  });
  TestBed.inject(GeographyStore);
  const fixture = TestBed.createComponent(ValueDetailsDialogComponent);
  for (let i = 0; i < 4; i++) {
    await fixture.whenStable();
  }
  return fixture.nativeElement as HTMLElement;
}

const text = (el: Element | null | undefined) =>
  (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
const testId = (el: HTMLElement, id: string) => el.querySelector(`[data-testid="${id}"]`);

describe('ValueDetailsDialogComponent (ADR-0084)', () => {
  it('gives the value, its rank, who made it, what it measures and its sources', async () => {
    const el = await open({
      datasetId: 'xx-population',
      indicatorId: 'population',
      placeId: 'XX1',
      period: '2024',
      value: 100,
    });
    expect(text(el.querySelector('h2'))).toBe('Population in North, 2024');
    expect(text(testId(el, 'value-details-value'))).toBe('100 people');
    expect(text(testId(el, 'value-details-rank'))).toContain('of 2');
    expect(text(testId(el, 'value-details-maker'))).toBe('Published by the source');
    expect(el.textContent).toContain('Residents on 1 January.');
    expect(text(testId(el, 'value-details-direction'))).toContain('Neither side is better');
    // Not a count: no "Which ones".
    expect(el.querySelector('#lx-value-details-which')).toBeNull();
    const source = testId(el, 'value-details-source');
    expect(text(source)).toContain('Test statistics');
    expect(
      source?.querySelector('a[href="https://creativecommons.org/licenses/by/4.0/"]'),
    ).not.toBeNull();
    const links = [...el.querySelectorAll('nav.onward a')].map((a) => a.getAttribute('href'));
    expect(links[0]).toBe('/datasets/xx-population#indicator-population');
    expect(links[1]).toContain('/explore?');
    expect(links[2]).toContain('/gods-eye?');
    expect(links[3]).toContain('/analytics?tab=compare');
    expect(links[3]).toContain('places=XX1');
  });

  it('leads to the value on the place’s page and to both maps with the place and period (ADR-0118)', async () => {
    const data = {
      datasetId: 'xx-population',
      indicatorId: 'population',
      placeId: 'XX1',
      period: '2024',
      value: 100,
    };
    const el = await open(data);
    const hrefs = [...el.querySelectorAll('a')].map((a) => a.getAttribute('href') ?? '');
    expect(hrefs).toContain('/places/XX1#value-xx-population/population');
    expect(testId(el, 'value-details-map')?.getAttribute('href')).toBe(
      '/explore?dataset=xx-population&indicator=population&level=nuts3&period=2024&place=XX1',
    );
    expect(testId(el, 'value-details-gods-eye')?.getAttribute('href')).toMatch(
      /^\/gods-eye\?layer=xx-population(\/|%2F)population&period=2024&place=XX1$/,
    );
    TestBed.resetTestingModule();
    // The country is no place on a map of places.
    expect(testId(await open({ ...data, placeId: 'XX' }), 'value-details-map')).toBeNull();
  });

  it('shows another source’s register as that source’s, with both counts and periods', async () => {
    const el = await open({
      datasetId: 'xx-totals',
      indicatorId: 'units',
      placeId: 'XX1',
      period: '2024',
      value: 26,
    });
    const related = text(testId(el, 'value-details-related'));
    expect(related).toContain(
      'Test statistics gives only the total for each place: 26 units (2024).',
    );
    expect(related).toContain(
      "Another source's register, Register of units: Listed units, lists 2 units here (2025).",
    );
    expect(
      [...el.querySelectorAll('[data-testid="items-item"]')].map((i) =>
        text(i.querySelector('.name')),
      ),
    ).toEqual(['Hotel Nord', 'Pensiunea Sud']);
    expect(text(testId(el, 'value-details-table'))).toBe('TUR101C');
    expect(testId(el, 'value-details-table')?.querySelector('a')?.getAttribute('href')).toBe(
      'https://stats.example/TUR101C',
    );
  });

  it('gathers a higher level’s register records from the places inside it', async () => {
    const el = await open({
      datasetId: 'xx-totals',
      indicatorId: 'units',
      placeId: 'XX',
      period: '2025',
      value: 40,
    });
    expect(text(testId(el, 'value-details-related'))).toContain('lists 3 units here (2025)');
    expect(el.querySelectorAll('[data-testid="items-item"]').length).toBe(3);
  });

  it('says when the source gives only totals, with its table', async () => {
    const el = await open({
      datasetId: 'xx-totals',
      indicatorId: 'beds',
      placeId: 'XX1',
      period: '2024',
      value: 80,
    });
    const totalsPart = testId(el, 'value-details-totals');
    expect(text(totalsPart)).toContain('Only the total for each place is published here');
    expect(totalsPart?.querySelector('a')?.getAttribute('href')).toBe(
      'https://stats.example/TUR102C',
    );
    expect(el.querySelector('lx-items-list')).toBeNull();
  });

  it('shows the records on the map, for the count itself and for a related register (ADR-0120)', async () => {
    const source = () => {
      const s = new ItemsSource({ ...catalog(), overlays: [testOverlay({ id: 'xx-units' })] });
      s.contentValue = {
        ...TEST_CONTENT,
        views: [
          {
            id: COUNT_LAYERS_VIEW,
            figures: [
              {
                id: 'units',
                refs: [{ datasetId: 'xx-register', indicatorId: 'listed' }],
                layers: ['xx-units'],
                texts: { partial: { en: 'Some have no position.' } },
              },
            ],
          },
        ],
      };
      return s;
    };
    const own = { datasetId: 'xx-register', indicatorId: 'listed', period: '2025', value: 2 };
    const el = await open({ ...own, placeId: 'XX1' }, source());
    const link = testId(el, 'value-details-things-on-map') as HTMLAnchorElement;
    expect(link.getAttribute('href')).toBe('/gods-eye?overlays=xx-units&place=XX1');
    expect(text(testId(el, 'value-details-things-partial'))).toBe('Some have no position.');
    link.click();
    expect(TestBed.inject(DialogRef).close).toHaveBeenCalled();
    TestBed.resetTestingModule();
    // The country: the whole map.
    const all = await open({ ...own, placeId: 'XX', value: 3 }, source());
    expect(testId(all, 'value-details-things-on-map')?.getAttribute('href')).toBe(
      '/gods-eye?overlays=xx-units',
    );
    TestBed.resetTestingModule();
    const totals = { datasetId: 'xx-totals', indicatorId: 'units', period: '2024', value: 26 };
    const related = await open({ ...totals, placeId: 'XX1' }, source());
    expect(testId(related, 'value-details-things-on-map')).not.toBeNull();
  });

  it('lists the dataset’s own records and says they make up the value', async () => {
    const el = await open({
      datasetId: 'xx-register',
      indicatorId: 'listed',
      placeId: 'XX1',
      period: '2025',
      value: 2,
    });
    expect(text(testId(el, 'value-details-summary'))).toBe(
      'Listed by the source here: 2; the value is 2 units.',
    );
    expect(el.querySelectorAll('[data-testid="items-item"]').length).toBe(2);
  });

  /** The catalog with the test knowledge: Income is connected to Population, Doctors… */
  function withKnowledge(): ItemsSource {
    const source = new ItemsSource({
      ...catalog(),
      countries: catalog().countries.map((c) => ({ ...c, knowledge: 'knowledge/XX.json' })),
    });
    source.knowledgeValue = TEST_KNOWLEDGE;
    return source;
  }
  const income: ValueDetailsData = {
    datasetId: 'xx-income',
    indicatorId: 'income',
    placeId: 'XX1',
    period: '2024',
    value: 100,
  };

  it('shows the connected data with the place’s own values, and closes when one is followed (ADR-0100)', async () => {
    const el = await open(income, withKnowledge());
    const panel = testId(el, 'connected-data');
    expect(text(panel?.querySelector('h3'))).toBe('Connected data');
    expect(text(panel?.querySelector('[data-kind="made-from"]'))).toContain('100 people');
    vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    panel!.querySelector('a')!.click();
    expect(TestBed.inject(DialogRef).close).toHaveBeenCalled();
  });

  describe('the way to the connected data', () => {
    /** The dialog in the page, so an element can hold the focus. */
    async function openInPage(data: ValueDetailsData, source?: ItemsSource): Promise<HTMLElement> {
      const el = await open(data, source);
      document.body.append(el);
      onTestFinished(() => el.remove());
      return el;
    }

    it('says near the top how many figures are connected, and goes to them', async () => {
      const el = await openInPage(income, withKnowledge());
      const jump = testId(el, 'value-details-to-connected') as HTMLButtonElement;
      const rows = el.querySelectorAll('[data-testid="connected-data-row"]').length;
      expect(rows).toBeGreaterThan(0);
      expect(text(jump)).toBe(`Connected data: ${rows}`);
      const heading = testId(el, 'connected-data')!.querySelector('h3');
      expect(document.activeElement).not.toBe(heading);
      jump.click();
      expect(document.activeElement).toBe(heading);
    });

    it('opens at them when asked', async () => {
      const focus = vi.spyOn(HTMLElement.prototype, 'focus');
      onTestFinished(() => focus.mockRestore());
      const el = await open({ ...income, openAt: 'connected' }, withKnowledge());
      expect(focus.mock.contexts).toEqual([testId(el, 'connected-data')!.querySelector('h3')]);
    });

    it('offers nothing where nothing is connected', async () => {
      const el = await open({ ...income, openAt: 'connected' });
      expect(testId(el, 'value-details-to-connected')).toBeNull();
    });
  });
});
