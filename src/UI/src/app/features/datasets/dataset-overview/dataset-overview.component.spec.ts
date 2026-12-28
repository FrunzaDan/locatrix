import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { Observable, of } from 'rxjs';
import { LocatrixDataSource } from '../../../core/data/data-source.service';
import { DatasetInfo } from '../../../interfaces/catalog';
import { ObservationsArtifact } from '../../../interfaces/observations';
import { ChoroplethMapComponent } from '../../../shared/map/choropleth-map/choropleth-map.component';
import {
  FakeDataSource,
  provideFakeData,
  testCatalog,
  testDataset,
} from '../../../testing/fake-data-source';
import { twoLevelCatalog, TwoLevelDataSource } from '../../../testing/gods-eye-page';
import { DatasetOverviewComponent } from './dataset-overview.component';

/** The fake data with two periods, so the coverage and the series have something to show. */
class TwoYears extends FakeDataSource {
  observationsRead = 0;

  override observations(datasetId: string): Observable<ObservationsArtifact> {
    this.observationsRead++;
    return of({
      datasetId,
      version: 'test',
      columns: ['indicator', 'geo', 'period', 'value'],
      rows: [
        ['population', 'XX', '2023', 290],
        ['population', 'XX1', '2023', 95],
        ['population', 'XX', '2024', 300],
        ['population', 'XX1', '2024', 100],
        ['population', 'XX2', '2024', 200],
      ],
    });
  }
}

const population = testDataset({
  indicators: [{ ...testDataset().indicators[0], direction: 'lower-is-better' }],
});

async function render(options: { dataset?: DatasetInfo; active?: boolean } = {}) {
  const dataset = options.dataset ?? population;
  const source = new TwoYears(testCatalog([dataset]));
  TestBed.configureTestingModule({
    providers: [
      ...provideFakeData(),
      { provide: LocatrixDataSource, useValue: source },
      provideRouter([]),
    ],
  });
  const fixture = TestBed.createComponent(DatasetOverviewComponent);
  fixture.componentRef.setInput('dataset', dataset);
  fixture.componentRef.setInput('active', options.active ?? true);
  fixture.componentRef.setInput('lastChanged', '01 Jan 2026');
  for (let i = 0; i < 3; i++) {
    await fixture.whenStable();
    fixture.detectChanges();
  }
  const el = fixture.nativeElement as HTMLElement;
  return {
    fixture,
    el,
    source,
    text: (selector: string) => el.querySelector(selector)?.textContent?.replace(/\s+/g, ' '),
    map: () =>
      fixture.debugElement.query(By.directive(ChoroplethMapComponent))?.componentInstance as
        ChoroplethMapComponent | undefined,
  };
}

describe('DatasetOverviewComponent', () => {
  it('maps the key indicator’s latest period at the level with boundaries, every place a link', async () => {
    const { map, el } = await render();
    expect([...(map()?.values().entries() ?? [])]).toEqual([
      ['XX1', 100],
      ['XX2', 200],
    ]);
    expect(map()?.ariaLabel()).toBe('Map of the regions coloured by Population, 2024');
    expect(el.querySelector('.caption')?.textContent).toBe('Population by regions, 2024');
    const explore = new URL(
      el.querySelector<HTMLAnchorElement>('[data-testid="dataset-map-explore"]')!.href,
    );
    expect(explore.searchParams.get('level')).toBe('nuts3');
    expect(explore.searchParams.get('period')).toBe('2024');
  });

  it('lists the highest and lowest places with links, and colours them only with a direction', async () => {
    const { el } = await render();
    const rows = [...el.querySelectorAll('lx-dataset-ends li')];
    expect(rows.map((r) => r.querySelector('a')?.textContent)).toEqual(['South', 'North']);
    expect(rows[0].querySelector('a')?.getAttribute('href')).toBe(
      '/places/XX2#value-xx-population/population',
    );
    // A total of something bad (ADR-0097) against the average: more is red, less green, the words only higher or lower.
    expect(rows[0].querySelector('.tone')?.classList).toContain('lx-verdict-worse');
    expect(rows[0].querySelector('.tone')?.textContent).toContain('Higher than');
    expect(rows[1].querySelector('.tone')?.classList).toContain('lx-verdict-better');

    const plain = await renderWithout();
    expect(plain.querySelectorAll('lx-dataset-ends .tone')).toHaveLength(0);
  });

  it('says sensitive or categorical values are not ranked', async () => {
    const sensitive = testDataset({
      indicators: [{ ...testDataset().indicators[0], sensitivity: 'identity' }],
    });
    const { el } = await render({ dataset: sensitive });
    expect(el.querySelector('lx-dataset-ends')).toBeNull();
    expect(el.textContent).toContain('Places are not ranked by this indicator');
  });

  it('spreads the values in columns that list their places', async () => {
    const { el, fixture } = await render();
    const columns = [...el.querySelectorAll<HTMLButtonElement>('lx-dataset-spread .column')];
    const filled = columns.filter((c) => !c.disabled);
    expect(filled).toHaveLength(2);
    // Named by its text (a hidden label); the drawn count is aria-hidden.
    expect(filled[0].querySelector('.lx-visually-hidden')?.textContent?.trim()).toBe(
      '1 region, at 100 people',
    );
    filled[1].click();
    fixture.detectChanges();
    expect(filled[1].getAttribute('aria-pressed')).toBe('true');
    const listed = el.querySelector('lx-dataset-spread .list a');
    expect(listed?.textContent).toBe('South');
    expect(listed?.getAttribute('href')).toBe('/places/XX2#value-xx-population/population');
  });

  it('counts the places with a value per level and period', async () => {
    const { el, text } = await render();
    const rows = [...el.querySelectorAll('lx-dataset-coverage .row')];
    expect(rows.map((r) => r.querySelector('.level')?.textContent)).toEqual(['Country', 'Regions']);
    expect(rows[1].querySelector('.summary')?.textContent).toBe(
      'Values in 2 of 2 periods; 2024: 2 of 2 regions',
    );
    expect(rows[1].querySelectorAll('.cell')).toHaveLength(2);
    // The country is one place: its row links to its page.
    expect(rows[0].querySelector('a')?.getAttribute('href')).toBe('/places/XX');
    expect(text('.glance')).toContain('2 regions');
    expect(text('.glance')).toContain('01 Jan 2026');
    expect(text('.glance')).toContain('CC BY 4.0');
  });

  it('draws each indicator’s country series with links onward', async () => {
    const { el } = await render();
    const card = el.querySelector('lx-dataset-indicator-cards li')!;
    expect(card.querySelector('polyline')).not.toBeNull();
    expect(card.querySelector('.summary')?.textContent).toBe('2023: 290 people → 2024: 300 people');
    const hrefs = [...card.querySelectorAll('a')].map((a) => a.getAttribute('href') ?? '');
    expect(hrefs[0]).toBe('/?tab=indicators#indicator-population');
    expect(hrefs.some((h) => h.startsWith('/explore?'))).toBe(true);
    expect(hrefs.some((h) => h.startsWith('/gods-eye?'))).toBe(true);
    expect(hrefs.some((h) => h.startsWith('/analytics?'))).toBe(true);
  });

  it('maps what the address names, leaves aside what it cannot show, and hands choices to the page', async () => {
    const two = twoLevelCatalog().datasets.find((d) => d.geoLevels.includes('lau'))!;
    const births = { ...two.indicators[0], id: 'births', name: 'Births' };
    const dataset = { ...two, indicators: [two.indicators[0], births] };
    TestBed.configureTestingModule({
      providers: [
        ...provideFakeData(),
        { provide: LocatrixDataSource, useValue: new TwoLevelDataSource() },
        provideRouter([]),
      ],
    });
    const fixture = TestBed.createComponent(DatasetOverviewComponent);
    const el = fixture.nativeElement as HTMLElement;
    const picked: unknown[] = [];
    fixture.componentInstance.picked.subscribe((q) => picked.push(q));
    const show = async (indicator?: string, level?: string) => {
      fixture.componentRef.setInput('askedIndicator', indicator);
      fixture.componentRef.setInput('askedLevel', level);
      await fixture.whenStable();
      return el
        .querySelector('.levels [aria-pressed="true"]')
        ?.textContent?.trim()
        .concat(' / ', el.querySelector('.caption')?.textContent ?? '');
    };
    fixture.componentRef.setInput('dataset', dataset);
    const plain = await show();
    expect(plain).toContain('Population by regions');
    expect(await show('population', 'lau')).toContain('Population by municipality');
    expect(await show('gone', 'nowhere')).toBe(plain);

    const levels = [...el.querySelectorAll<HTMLButtonElement>('.levels button')];
    levels.forEach((b) => b.click());
    const select = el.querySelector<HTMLSelectElement>(
      '[data-testid="dataset-overview-indicator"]',
    );
    // Only an indicator with values can be picked: the fake data has none for births.
    expect(select).toBeNull();
    expect(picked).toEqual([{ level: null }, { level: 'lau' }]);
  });

  it('starts another indicator from its own level, the key one without a parameter', async () => {
    const births = { ...population.indicators[0], id: 'births', name: 'Births' };
    const { fixture } = await render({
      dataset: testDataset({ indicators: [population.indicators[0], births] }),
    });
    const picked: unknown[] = [];
    fixture.componentInstance.picked.subscribe((q) => picked.push(q));
    const overview = fixture.componentInstance as unknown as { mapIndicator(id: string): void };
    overview.mapIndicator('births');
    overview.mapIndicator('population');
    expect(picked).toEqual([
      { indicator: 'births', level: null },
      { indicator: null, level: null },
    ]);
  });

  it('loads nothing until the Overview is shown', async () => {
    const { source, el } = await render({ active: false });
    expect(source.observationsRead).toBe(0);
    expect(el.querySelector('lx-dataset-overview-map')).toBeNull();
    expect(el.querySelector('lx-dataset-coverage')).toBeNull();
  });
});

/** The same page for an indicator without a better side. */
async function renderWithout(): Promise<HTMLElement> {
  TestBed.resetTestingModule();
  return (await render({ dataset: testDataset() })).el;
}
