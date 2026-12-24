import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { map, Observable, of, throwError } from 'rxjs';
import { APP_CONFIG } from '../../../core/config/app-config.constants';
import { LocatrixDataSource } from '../../../core/data/data-source.service';
import { Catalog, IndicatorRef } from '../../../interfaces/catalog';
import { KnowledgeArtifact } from '../../../interfaces/knowledge';
import { LinksArtifact } from '../../../interfaces/links';
import { FakeDataSource, TEST_CONFIG, testDataset } from '../../../testing/fake-data-source';
import { placeCatalog } from '../../../testing/place-fixture';
import { TEST_KNOWLEDGE } from '../../../testing/test-knowledge';
import { TEST_LINKS } from '../../../testing/test-links';
import { ConnectedDataComponent } from './connected-data.component';

const withKnowledge = (catalog: Catalog): Catalog => ({
  ...catalog,
  countries: catalog.countries.map((c) => ({ ...c, knowledge: 'knowledge/XX.json' })),
});

class ConnectedSource extends FakeDataSource {
  knowledgeRequests = 0;
  linksFail = false;
  linksValue: LinksArtifact = TEST_LINKS;
  knowledgeFails = false;

  constructor(catalog = withKnowledge(placeCatalog())) {
    super(catalog);
    this.knowledgeValue = TEST_KNOWLEDGE;
  }

  override knowledge(countryCode: string): Observable<KnowledgeArtifact> {
    this.knowledgeRequests++;
    return this.knowledgeFails
      ? throwError(() => new Error('offline'))
      : super.knowledge(countryCode);
  }

  override links(): Observable<LinksArtifact> {
    return this.linksFail ? throwError(() => new Error('offline')) : of(this.linksValue);
  }
}

const income: IndicatorRef = { datasetId: 'xx-income', indicatorId: 'income' };

describe('ConnectedDataComponent (ADR-0100)', () => {
  async function render(
    source: ConnectedSource,
    indicator: IndicatorRef = income,
    placeId: string | null = null,
  ) {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: LocatrixDataSource, useValue: source },
        { provide: APP_CONFIG, useValue: TEST_CONFIG },
      ],
    });
    const fixture = TestBed.createComponent(ConnectedDataComponent);
    fixture.componentRef.setInput('indicator', indicator);
    fixture.componentRef.setInput('placeId', placeId);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    return { el, fixture };
  }
  const text = (el: Element | null | undefined) => (el?.textContent ?? '').replace(/\s+/g, ' ');
  const group = (el: HTMLElement, kind: string) => el.querySelector(`[data-kind="${kind}"]`);

  it('groups the connected figures in plain words, each other figure once, with where it leads', async () => {
    const { el } = await render(new ConnectedSource());
    expect(text(el.querySelector('[data-testid="connected-data-concept"]'))).toContain(
      'Income. What people earn.',
    );
    // The pattern comes first and takes doctors, which income is also worked out from.
    const pattern = group(el, 'goes-with')!;
    expect(text(pattern)).toContain(
      'where one is higher the other tends to be higher too (ρ 0.92)',
    );
    const href = pattern.querySelector('a')!.getAttribute('href')!;
    expect(href).toContain('/analytics?tab=correlation');
    expect(decodeURIComponent(href)).toContain(
      'x=xx-income/income&xperiod=2024&y=xx-doctors/doctors',
    );
    expect(href).toContain('level=nuts3');
    const made = group(el, 'made-from')!;
    expect(made.querySelectorAll('li')).toHaveLength(1);
    expect(made.querySelector('a')!.getAttribute('href')).toBe(
      '/datasets/xx-population#indicator-population',
    );
    expect(text(el.querySelector('[data-testid="connected-data-caveat"]'))).toContain('not causes');
    // Without a place, no value is shown.
    expect(el.querySelector('.here')).toBeNull();
  });

  it('shows the place’s own value of each figure, and says when it has none', async () => {
    const { el } = await render(new ConnectedSource(), income, 'XX2');
    expect(text(group(el, 'made-from')?.querySelector('.here'))).toContain('2024');
    expect(text(group(el, 'goes-with')?.querySelector('.here'))).toContain('No value here');
    // The place is kept where it has the figure (ADR-0118); a place without a value is not on the chart.
    expect(group(el, 'made-from')!.querySelector('a')!.getAttribute('href')).toBe(
      '/places/XX2#value-xx-population/population',
    );
    expect(group(el, 'goes-with')!.querySelector('a')!.getAttribute('href')).not.toContain(
      'cplace',
    );
    expect(el.querySelector('.fit')).toBeNull();
  });

  it('sets the place’s values of a pattern’s year side by side, and says whether it fits', async () => {
    const source = new ConnectedSource();
    const level = TEST_LINKS.levels[1];
    source.linksValue = {
      ...TEST_LINKS,
      levels: [
        {
          ...level,
          // Doctors (x) and income (y), both of 2024.
          links: [
            { ...level.links[0], middleX: { low: 4, high: 6 }, middleY: { low: 40, high: 60 } },
          ],
        },
      ],
    };
    const latest = { period: '2025', of: 40, rank: 4, percentile: 50 };
    const series = (id: string, indicator: string, values: readonly number[]) => ({
      id,
      version: '20260101-abcdef12',
      periods: ['2024', '2025'],
      indicators: [{ id: indicator, values, latest: { ...latest, value: values[1] } }],
    });
    const place = source.place.bind(source);
    // In 2024 income is above the middle and doctors below it; in 2025 it is the other way round.
    source.place = (...args) =>
      place(...args).pipe(
        map((file) => ({
          ...file,
          datasets: [
            series('xx-income', 'income', [90, 10]),
            series('xx-doctors', 'doctors', [1, 8]),
          ],
        })),
      );
    const { el } = await render(source, income, 'XX1');
    const row = group(el, 'goes-with')!.querySelector('li')!;
    expect(text(row.querySelector('.fit'))).toBe('This place does not fit the pattern.');
    expect(text(row.querySelector('.years'))).toBe('Both figures are from 2024.');
    expect(text(row.querySelector('.then'))).toMatch(/^Here, this figure was 90.* in 2024\.$/);
    expect(text(row.querySelector('.here'))).toMatch(/^1\b.*2024$/);
    // The pattern opens with the place picked out.
    expect(row.querySelector('a')!.getAttribute('href')).toContain('cplace=XX1');
    expect(text(el.querySelector('[data-testid="connected-data-caveat"]'))).toContain(
      'A place fits a pattern when',
    );
  });

  it('draws nothing where no knowledge is published (and asks for none) or nothing is connected', async () => {
    const none = new ConnectedSource(placeCatalog());
    const { el } = await render(none);
    expect(el.children).toHaveLength(0);
    expect(none.knowledgeRequests).toBe(0);

    TestBed.resetTestingModule();
    const alone = new ConnectedSource();
    alone.knowledgeValue = { ...TEST_KNOWLEDGE, concepts: [], relations: [] };
    alone.linksFail = true;
    expect((await render(alone)).el.children).toHaveLength(0);
  });

  it('keeps the other groups when the patterns fail, and offers to try again when the knowledge does', async () => {
    const source = new ConnectedSource();
    source.linksFail = true;
    const { el } = await render(source);
    expect(text(el)).toContain('The patterns across places could not be loaded.');
    expect(group(el, 'goes-with')).toBeNull();
    expect(group(el, 'made-from')!.querySelectorAll('li')).toHaveLength(2);
    expect(el.querySelector('[data-testid="connected-data-caveat"]')).toBeNull();

    TestBed.resetTestingModule();
    const broken = new ConnectedSource();
    broken.knowledgeFails = true;
    const failed = await render(broken);
    expect(text(failed.el)).toContain('The connected data could not be loaded.');
    broken.knowledgeFails = false;
    failed.el.querySelector('button')!.click();
    await failed.fixture.whenStable();
    expect(group(failed.el, 'made-from')).not.toBeNull();
  });

  it('shows the first figures of a long group and all of them on request', async () => {
    const ids = ['a', 'b', 'c', 'd', 'e', 'f'];
    const catalog = placeCatalog();
    const source = new ConnectedSource(
      withKnowledge({
        ...catalog,
        datasets: [
          ...catalog.datasets,
          testDataset({
            id: 'xx-many',
            title: 'Many',
            indicators: ids.map((id) => ({ ...testDataset().indicators[0], id, name: id })),
          }),
        ],
      }),
    );
    source.knowledgeValue = {
      ...TEST_KNOWLEDGE,
      concepts: [],
      relations: [
        {
          kind: 'part-of',
          relations: ids.slice(1).map((id) => ({ from: `xx-many/${id}`, to: 'xx-many/a' })),
        },
      ],
    };
    const { el, fixture } = await render(source, { datasetId: 'xx-many', indicatorId: 'a' });
    expect(group(el, 'parts')!.querySelectorAll('li')).toHaveLength(4);
    const all = group(el, 'parts')!.querySelector('button')!;
    expect(text(all).trim()).toBe('Show all 5');
    all.click();
    await fixture.whenStable();
    expect(group(el, 'parts')!.querySelectorAll('li')).toHaveLength(5);
    expect(group(el, 'parts')!.querySelector('button')).toBeNull();
  });
});
