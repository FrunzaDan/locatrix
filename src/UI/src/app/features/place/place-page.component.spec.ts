import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter, Router, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { map, NEVER, Observable, of, throwError } from 'rxjs';
import { Catalog } from '../../interfaces/catalog';
import { GeoLevel, GeographyArtifact } from '../../interfaces/geography';
import { PlaceArtifact } from '../../interfaces/place';
import { LocatrixDataSource } from '../../core/data/data-source.service';
import {
  FakeDataSource,
  provideFakeData,
  testCatalog,
  withContent,
} from '../../testing/fake-data-source';
import { placeCatalog, testPlaceFile } from '../../testing/place-fixture';
import {
  lauEntity,
  LAU_ID,
  sectionsCatalog,
  sectionsPlaceFile,
} from '../../testing/place-sections-fixture';
import { TEST_CHECKS } from '../../testing/test-checks';
import { ChecksArtifact } from '../../interfaces/checks';
import { CompositionBarComponent } from '../../shared/ui/composition-bar/composition-bar.component';
import { PageTabsService } from '../../core/stores/page-tabs.service';
import { PlacePageComponent } from './place-page.component';
import { withSameNames } from '../../testing/same-names';

/** The fake country, with a former id for North and place files changed by `edit`. */
class PlaceSource extends FakeDataSource {
  constructor(
    catalog: Catalog,
    private readonly edit: (file: PlaceArtifact) => PlaceArtifact = (f) => f,
    private readonly failing = false,
  ) {
    super(catalog);
  }

  override geography(countryCode: string): Observable<GeographyArtifact> {
    return super.geography(countryCode).pipe(
      map((g) => ({
        ...g,
        entities: g.entities.map((e) => (e.id === 'XX1' ? { ...e, formerIds: ['XX9'] } : e)),
      })),
    );
  }

  override place(countryCode: string, level: GeoLevel, placeId: string): Observable<PlaceArtifact> {
    return this.failing
      ? throwError(() => new Error('404'))
      : super.place(countryCode, level, placeId).pipe(map(this.edit));
  }
}

/**
 * The sections fixture (wave 15): Northville (lau) in North, child categories, parts of a whole, a categorical value
 * and `checks.json`; `failing` place ids fail to load.
 */
class SectionsSource extends FakeDataSource {
  constructor(private readonly failing: readonly string[] = []) {
    super(sectionsCatalog());
  }

  override geography(countryCode: string): Observable<GeographyArtifact> {
    return super
      .geography(countryCode)
      .pipe(map((g) => ({ ...g, entities: [...g.entities, lauEntity(countryCode)] })));
  }

  override place(
    _countryCode: string,
    level: GeoLevel,
    placeId: string,
  ): Observable<PlaceArtifact> {
    const file = sectionsPlaceFile(placeId);
    return file && file.level === level && !this.failing.includes(placeId)
      ? of(file)
      : throwError(() => new Error(`No place file ${placeId}`));
  }

  override checks(): Observable<ChecksArtifact> {
    return of(TEST_CHECKS);
  }
}

async function openFixture(
  id: string,
  catalog: Catalog = placeCatalog(),
  source: FakeDataSource = new PlaceSource(catalog),
  tab?: string,
  { everyTab = true }: { everyTab?: boolean } = {},
): Promise<ComponentFixture<PlacePageComponent>> {
  TestBed.configureTestingModule({
    providers: [
      ...provideFakeData(catalog),
      { provide: LocatrixDataSource, useValue: source },
      provideRouter([]),
    ],
  });
  const fixture = TestBed.createComponent(PlacePageComponent);
  fixture.componentRef.setInput('id', id);
  if (tab) {
    fixture.componentRef.setInput('tab', tab);
  }
  await fixture.whenStable();
  // A tab's panel is built when first opened (builtTabs): open each once, then the one asked for.
  if (everyTab) {
    const panels = [...(fixture.nativeElement as HTMLElement).querySelectorAll('[data-tab-panel]')];
    for (const panel of panels) {
      fixture.componentRef.setInput('tab', panel.getAttribute('data-tab-panel'));
      await fixture.whenStable();
    }
    fixture.componentRef.setInput('tab', tab);
    await fixture.whenStable();
  }
  return fixture;
}

async function open(
  id: string,
  catalog: Catalog = placeCatalog(),
  source: FakeDataSource = new PlaceSource(catalog),
  tab?: string,
): Promise<{ el: HTMLElement; router: Router }> {
  const fixture = await openFixture(id, catalog, source, tab);
  return { el: fixture.nativeElement as HTMLElement, router: TestBed.inject(Router) };
}

function text(el: Element | null | undefined): string {
  return (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
}

function rowOf(el: HTMLElement, indicator: string): HTMLTableRowElement {
  return [...el.querySelectorAll<HTMLTableRowElement>('.values-table tbody tr')].find((r) =>
    text(r.querySelector('th')).startsWith(indicator),
  )!;
}

describe('PlacePageComponent', () => {
  it('names the place in the tab title and the printed address after every navigation', async () => {
    const catalog = placeCatalog();
    TestBed.configureTestingModule({
      providers: [
        ...provideFakeData(catalog),
        { provide: LocatrixDataSource, useValue: new PlaceSource(catalog) },
        provideRouter(
          [{ path: 'places/:id', title: 'Place · App', component: PlacePageComponent }],
          withComponentInputBinding(),
        ),
      ],
    });
    const before = window.location.href;
    const harness = await RouterTestingHarness.create();
    const go = async (url: string) => {
      window.history.replaceState(null, '', url);
      await harness.navigateByUrl(url);
      await harness.fixture.whenStable();
    };
    const link = () => text(harness.routeNativeElement?.querySelector('.print-colophon'));
    await go('/places/XX1');
    expect(document.title).toMatch(/^North · /);
    // The router writes the route's title again on each of these.
    await go('/places/XX1?tab=economy');
    expect(document.title).toMatch(/^North · /);
    expect(link()).toContain('/places/XX1?tab=economy');
    await go('/places/XX1?tab=economy#place-ds-xx-income');
    expect(document.title).toMatch(/^North · /);
    await go('/places/XX2');
    expect(document.title).toMatch(/^South · /);
    expect(link()).toMatch(/\/places\/XX2$/);
    window.history.replaceState(null, '', before);
  });

  it('opens at the figure a link names, in the tab that holds it (ADR-0118)', async () => {
    const catalog = placeCatalog();
    TestBed.configureTestingModule({
      providers: [
        ...provideFakeData(catalog),
        { provide: LocatrixDataSource, useValue: new PlaceSource(catalog) },
        provideRouter(
          [{ path: 'places/:id', component: PlacePageComponent }],
          withComponentInputBinding(),
        ),
      ],
    });
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/places/XX1#value-xx-income/income');
    await harness.fixture.whenStable();
    expect(TestBed.inject(Router).url).toBe('/places/XX1?tab=economy#value-xx-income/income');
    const row = document.getElementById('value-xx-income/income');
    expect(row?.tagName).toBe('TR');
    expect(row?.closest<HTMLElement>('.tab-panel')?.hidden).toBe(false);
    // A figure the place does not have: its Overview, the address as it came.
    await harness.navigateByUrl('/places/XX1#value-xx-none/none');
    await harness.fixture.whenStable();
    expect(TestBed.inject(Router).url).toBe('/places/XX1#value-xx-none/none');
    expect(
      harness.routeNativeElement?.querySelector<HTMLElement>('[data-tab-panel="overview"]')?.hidden,
    ).toBe(false);
  });

  it('shows the header and every value by category in catalog order', async () => {
    const { el } = await open('XX1');
    const h1 = el.querySelectorAll('h1');
    expect(h1).toHaveLength(1);
    expect(text(h1[0])).toBe('North');
    expect(text(el.querySelector('.eyebrow'))).toBe('Region');
    expect(text(el.querySelector('lx-place-breadcrumbs li.parent'))).toBe('Testland');
    expect(el.querySelector('lx-place-breadcrumbs li.parent a')?.getAttribute('href')).toBe(
      '/places/XX',
    );
    expect(text(el.querySelector('lx-place-breadcrumbs [aria-current="page"]'))).toBe('North');
    // The tabs: the Overview first and shown; a category tab names itself in the address.
    const tabs = [...el.querySelectorAll('[data-testid="place-tabs"] a')];
    expect(tabs.map(text)).toEqual([
      'Overview',
      'Stands out',
      // The theme before its tabs; economy is the only tab of its own.
      'People',
      'Demographics',
      'Health',
      'Economy',
      'Around',
      'Data and sources',
    ]);
    expect(tabs[0].getAttribute('aria-current')).toBe('page');
    expect(tabs[2].getAttribute('href')).toBe('/?tab=demographics');
    expect(tabs[5].getAttribute('href')).toBe('/?tab=economy');
    expect(el.querySelector('[data-tab-panel="overview"]')?.hasAttribute('hidden')).toBe(false);
    expect(el.querySelector('[data-tab-panel="economy"]')?.hasAttribute('hidden')).toBe(true);
    expect(el.querySelector('lx-copy-link')).not.toBeNull();
    const map = [...el.querySelectorAll('a')].find((a) => text(a) === 'Show on map');
    expect(map?.getAttribute('href')).toBe('/gods-eye?place=XX1');
    const explore = [...el.querySelectorAll('lx-place-header-actions a')].find(
      (a) => text(a) === 'Explore',
    );
    expect(explore?.getAttribute('href')).toBe(
      '/explore?dataset=xx-population&indicator=population&level=nuts3&place=XX1',
    );

    // The catalog's featured indicators have no tiles of their own here (ADR-0127): they are among the key values.
    expect(el.querySelector('lx-kpi-card')).toBeNull();

    expect([...el.querySelectorAll('.category-head h2')].map(text)).toEqual([
      'Economy',
      'Demographics',
      'Health',
    ]);
    expect([...el.querySelectorAll('.values-table caption')].map(text)).toEqual([
      'Income by region',
      'Population by region',
      'Doctors by region',
    ]);
    // Headings in order: h1, then h2 sections, then h3 categories.
    const levels = [...el.querySelectorAll('h1, h2, h3')].map((h) => Number(h.tagName[1]));
    levels.forEach((l, i) => expect(l - (levels[i - 1] ?? 0)).toBeLessThanOrEqual(1));
  });

  it('opens on an Overview of key values by category, each linked to its tab, the dataset and the map', async () => {
    const { el } = await open('XX1');
    const overview = el.querySelector<HTMLElement>(
      '[data-tab-panel="overview"] lx-place-overview',
    )!;
    const cards = [...overview.querySelectorAll('article.card')];
    expect(cards.map((c) => text(c.querySelector('h3')))).toEqual([
      'Economy',
      'Demographics',
      'Health',
    ]);
    // The heading opens the category's own page; the foot opens its tab here.
    expect(cards[0].querySelector('a.card-title')?.getAttribute('href')).toBe(
      '/categories/economy',
    );
    expect(cards[0].querySelector('a.card-foot')?.getAttribute('href')).toBe('/?tab=economy');
    expect(text(cards[0].querySelector('.metric-name'))).toBe('Income per person');
    expect(cards[0].querySelector('.metric-name')?.getAttribute('href')).toBe(
      '/datasets/xx-income#indicator-income',
    );
    expect(text(cards[0].querySelector('.metric-value'))).toContain('1,200 EUR');
    expect(cards[0].querySelector('.metric-value a')?.getAttribute('href')).toContain(
      '/explore?dataset=xx-income&indicator=income',
    );
    expect(text(cards[0].querySelector('.card-foot'))).toBe('See the 1 value');
    // The big numbers and the fingerprint: one dot per ranked value, rows linking to their tabs.
    expect(text(overview.querySelector('.stat'))).toContain('Values in 3 categories');
    // Too few regions for one to stand out: no number that leads to an empty list.
    expect(overview.querySelector('.stat.good, .stat.low')).toBeNull();
    const fp = [...overview.querySelectorAll('.fp-row')];
    expect(fp.map((r) => text(r.querySelector('.fp-name')))).toEqual(['Economy', 'Demographics']);
    expect(fp[0].querySelector('.fp-name')?.getAttribute('href')).toBe('/?tab=economy');
    expect(fp[0].querySelectorAll('.fp-dot')).toHaveLength(1);
    // Each dot opens its value on the dataset's page and, under the pointer, shows a card naming it.
    const dot = fp[0].querySelector<HTMLAnchorElement>('.fp-dot');
    expect(dot?.getAttribute('href')).toBe('/datasets/xx-income#indicator-income');
    expect(fp[0].querySelector('.fp-card')).toBeNull();
    dot?.dispatchEvent(new MouseEvent('mouseenter'));
    await new Promise((r) => setTimeout(r));
    const card = fp[0].querySelector('.fp-card');
    expect(text(card?.querySelector('.lx-hc-line'))).toContain('1,200 EUR');
    expect(text(card?.querySelector('.lx-hc-hint'))).toBe('Click to open this value');
    dot?.dispatchEvent(new MouseEvent('mouseleave'));
    await new Promise((r) => setTimeout(r));
    expect(fp[0].querySelector('.fp-card')).toBeNull();
    // Where it ranks: one key value per category with a position, its category linking to its tab.
    const ranks = [...overview.querySelectorAll('lx-place-rank-plot .row')];
    expect(ranks.map((r) => text(r.querySelector('.name')))).toEqual(['Economy', 'Demographics']);
    expect(ranks[0].querySelector('.name')?.getAttribute('href')).toBe('/?tab=economy');
    // A map button colours the map with that value; only one is pressed.
    const buttons = [...overview.querySelectorAll<HTMLButtonElement>('lx-place-rank-plot .map-it')];
    expect(buttons.length).toBe(2);
    buttons[0].click();
    await new Promise((r) => setTimeout(r));
    expect(buttons.map((b) => b.getAttribute('aria-pressed'))).toEqual(['true', 'false']);
  });

  it('shows the tab the address names and slides it in from the side travelled', async () => {
    const fixture = await openFixture('XX1', placeCatalog(), undefined, 'health');
    const el = fixture.nativeElement as HTMLElement;
    const shown = () =>
      [...el.querySelectorAll('[data-tab-panel]')]
        .filter((p) => !p.hasAttribute('hidden'))
        .map((p) => p.getAttribute('data-tab-panel'));
    expect(shown()).toEqual(['health']);
    expect(
      el.querySelector('[data-testid="place-tabs"] a[aria-current="page"]')?.textContent,
    ).toContain('Health');
    fixture.componentRef.setInput('tab', 'economy');
    await fixture.whenStable();
    expect(shown()).toEqual(['economy']);
    const panels = el.querySelector<HTMLElement>('.tab-panels')!;
    expect(panels.style.getPropertyValue('--lx-tab-dir')).toBe('1');
    fixture.componentRef.setInput('tab', 'nope');
    await fixture.whenStable();
    expect(shown()).toEqual(['overview']);
  });

  it('shows another place side by side in a tab after the Overview while `vs` names one (UX wave 4)', async () => {
    const fixture = await openFixture('XX1', placeCatalog(), undefined, 'versus');
    fixture.componentRef.setInput('vs', 'XX2');
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const tabs = [...el.querySelectorAll('[data-testid="place-tabs"] a')];
    expect(tabs.slice(0, 3).map(text)).toEqual(['Overview', 'vs South', 'Stands out']);
    expect(text(el.querySelector('[data-testid="place-tabs"] a[aria-current="page"]'))).toBe(
      'vs South',
    );
    const panel = el.querySelector('[data-tab-panel="versus"]')!;
    expect(panel.hasAttribute('hidden')).toBe(false);
    expect([...panel.querySelectorAll('.place .name')].map(text)).toEqual(['North', 'South']);
    // The search palette's "On this page" keeps `vs`, so its tabs keep the side-by-side one.
    const palette = TestBed.inject(PageTabsService).tabs();
    expect(palette.find((t) => t.id === 'versus')?.link.queryParams).toEqual({
      tab: 'versus',
      vs: 'XX2',
    });
    // Each neighbour can be put side by side.
    const neighbour = el.querySelector('li.neighbour lx-versus-link a');
    expect(neighbour?.getAttribute('href')).toBe('/?tab=versus&vs=XX2');
    // Another level: the tab says so and offers a picker.
    fixture.componentRef.setInput('vs', 'XX');
    await fixture.whenStable();
    expect(text(el.querySelector('[data-testid="place-tabs"] a[aria-current="page"]'))).toBe(
      'Side by side',
    );
    expect(text(el.querySelector('[data-testid="versus-refused"]'))).toContain('Testland is a');
    // Without `vs` there is no such tab.
    fixture.componentRef.setInput('vs', undefined);
    await fixture.whenStable();
    expect(el.querySelector('[data-tab-panel="versus"]')).toBeNull();
    expect([...el.querySelectorAll('[data-testid="place-tabs"] a')].map(text)).not.toContain(
      'Side by side',
    );
  });

  it('opens the side-by-side tab when a link sets `vs` without a tab', async () => {
    const fixture = await openFixture('XX1');
    const router = TestBed.inject(Router);
    fixture.componentRef.setInput('vs', 'XX2');
    await fixture.whenStable();
    expect(router.url).toBe('/?tab=versus');
  });

  it('gives each value its period, flag, verdict in words, rank and sparkline', async () => {
    const { el } = await open('XX1');
    const income = rowOf(el, 'Income per person');
    const cells = [...income.querySelectorAll('td')].map(text);
    expect(cells[0]).toContain('1,200 EUR');
    expect(income.querySelector('lx-value-flag')?.textContent).toContain('provisional');
    expect(cells[1]).toBe('2024');
    // A rate with a direction against the country's value: better, a thumb.
    expect(cells[2]).toBe('Better than Testland');
    expect(income.querySelector('lx-icon.lx-verdict-better')).not.toBeNull();
    expect(cells[3]).toContain('best of 2');
    const onward = [...income.querySelectorAll('td.map a')].map((a) => a.getAttribute('href'));
    expect(onward[1]).toBe('/gods-eye?layer=xx-income%2Fincome&period=2024&place=XX1');
    expect(onward[2]).toBe('/analytics?tab=compare&indicator=xx-income%2Fincome&places=XX1,XX');
    expect(income.querySelector('th a.indicator-name')?.getAttribute('href')).toBe(
      '/datasets/xx-income#indicator-income',
    );
    expect(el.querySelectorAll('lx-place-dataset lx-source-chip').length).toBeGreaterThan(0);
    expect(cells[3]).toContain('Better than 100% of regions');
    // The sparkline in words: its ends, the year the annual series misses, the flagged value (ADR-0080 idea 3).
    expect(text(income.querySelector('lx-sparkline .lx-visually-hidden'))).toBe(
      '2022: 900 EUR → 2024: 1,200 EUR. No value for 2023. Flag in 2024: provisional',
    );
    expect(
      income
        .querySelector('a[aria-label="Show Income per person on the map"]')
        ?.getAttribute('href'),
    ).toBe('/explore?dataset=xx-income&indicator=income&level=nuts3&period=2024&place=XX1');

    // A total without a direction against the average of the places: lower, an arrow, never red.
    const population = rowOf(el, 'Population');
    const verdict = [...population.querySelectorAll('td')].map(text)[2];
    expect(verdict).toBe('Lower than the average (150 people)');
    expect(population.querySelector('lx-icon.lx-verdict-lower')).not.toBeNull();
    expect(population.querySelector('.lx-verdict-worse')).toBeNull();
    expect(text(population)).toContain('2nd highest of 2');
    // One value: no sparkline.
    expect(population.querySelector('lx-sparkline')).toBeNull();
  });

  it('lists the neighbours, the data gaps and the sources', async () => {
    const { el } = await open('XX2');
    const neighbours = el.querySelector('section[aria-labelledby="place-neighbours"]')!;
    expect(neighbours.querySelector('a')?.getAttribute('href')).toBe('/places/XX1');
    expect(text(neighbours.querySelector('a'))).toBe('North');
    const gaps = [...el.querySelectorAll('.gaps a')];
    expect(gaps.map((a) => [text(a), a.getAttribute('href')])).toEqual([
      ['Income by region', '/datasets/xx-income'],
      ['Doctors by region', '/datasets/xx-doctors'],
    ]);
    expect(text(el.querySelector('lx-source-attribution'))).toContain('Source: Test office');
    expect(el.querySelector('lx-data-disclaimer')).not.toBeNull();
  });

  it('tells a neighbour of the same name apart, and the browser tab too', async () => {
    const source = withSameNames(new PlaceSource(placeCatalog()));
    const { el } = await open('XX2', placeCatalog(), source);
    const neighbours = el.querySelector('section[aria-labelledby="place-neighbours"]')!;
    expect(text(neighbours.querySelector('a'))).toBe('Alba, East');
    expect(document.title).toContain('Alba, West ·');
  });

  it('offers the JSON download and reads the credits entries only when it is pressed', async () => {
    const source = new PlaceSource(placeCatalog());
    const whole = vi.spyOn(source, 'wholePlace').mockReturnValue(NEVER);
    const { el } = await open('XX1', placeCatalog(), source);
    const json = [...el.querySelectorAll('button')].find((b) => text(b) === 'JSON')!;
    expect(whole).not.toHaveBeenCalled();
    json.click();
    expect(whole).toHaveBeenCalledWith(testPlaceFile('XX1'));
  });

  it('says where the place stands out, better/worse only with a direction', async () => {
    const source = new PlaceSource(placeCatalog(), (file) => ({
      ...file,
      peers: { count: 40 },
      datasets: file.datasets.map((d) => ({
        ...d,
        indicators: d.indicators.map((i) =>
          i.latest
            ? {
                ...i,
                latest: {
                  ...i.latest,
                  of: 40,
                  ...(i.id === 'income'
                    ? { rank: 2, percentile: 97.4 }
                    : { rank: 39, percentile: 2.6 }),
                },
              }
            : i,
        ),
      })),
    }));
    const { el } = await open('XX1', placeCatalog(), source);
    const panel = el.querySelector('[data-tab-panel="stand-out"]')!;
    // The best (or highest) first, then the worst (or lowest), each as a row of the chart.
    expect([...panel.querySelectorAll('.group-head')].map(text)).toEqual([
      'Among the best or highest',
      'Among the worst or lowest',
    ]);
    // Each category is named once, with a link to its tab, and the ends of the track once per list (ADR-0126).
    expect(panel.querySelectorAll('.group h4 a').length).toBe(
      panel.querySelectorAll('.group').length,
    );
    expect(panel.querySelectorAll('.row a.sub')).toHaveLength(0);
    expect(panel.querySelectorAll('.scale')).toHaveLength(2);
    const items = [...panel.querySelectorAll('lx-place-rank-plot .row')];
    expect(items.map(text)).toEqual([
      expect.stringContaining('Income per person'),
      expect.stringContaining('Population'),
      expect.stringContaining('Doctors'),
    ]);
    expect(text(items[0])).toContain('1,200 EUR');
    expect(text(items[0])).toContain('Better than 97.4% of regions (2nd best of 40)');
    expect(items[0].querySelector('.value a')?.getAttribute('href')).toContain('/explore?');
    expect(items[0].querySelector('lx-icon.lx-verdict-better')).not.toBeNull();
    expect(text(items[1])).toContain('100 people');
    expect(text(items[1])).toContain('Lower than 97.4% of regions (39th highest of 40)');
    expect(items[1].querySelector('lx-icon.lx-verdict-lower')).not.toBeNull();
    expect(panel.querySelector('lx-icon.lx-verdict-worse')).toBeNull();
    // The Overview names them too and links to the tab.
    const overview = el.querySelector('[data-tab-panel="overview"]')!;
    expect(text(overview.querySelector('.stand-out-head'))).toBe('3 values stand out');
  });

  it('ranks among places of a similar size with the position words Explore uses', async () => {
    const source = new PlaceSource(placeCatalog(), (file) => ({
      ...file,
      peers: {
        count: 2,
        band: {
          datasetId: 'xx-population',
          indicatorId: 'population',
          period: '2024',
          index: 1,
          of: 5,
          from: 100,
          to: 200,
          count: 2,
        },
      },
      datasets: file.datasets.map((d) => ({
        ...d,
        indicators: d.indicators.map((i) =>
          i.latest ? { ...i, latest: { ...i.latest, bandRank: 1, bandOf: 2 } } : i,
        ),
      })),
    }));
    const { el } = await open('XX1', placeCatalog(), source);
    expect(text(rowOf(el, 'Income per person'))).toContain(
      'Best of 2 regions with 100–200 inhabitants (2024)',
    );
  });

  it('downloads every value in long format with the credit notes', async () => {
    const blobs: Blob[] = [];
    const names: string[] = [];
    vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
      blobs.push(blob as Blob);
      return 'blob:test';
    });
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      names.push(this.download);
    });
    try {
      const { el } = await open('XX1');
      [...el.querySelectorAll('button')].find((b) => text(b) === 'CSV')!.click();
      expect(names).toEqual(['north-xx1.csv']);
      const lines = (await blobs[0].text()).replace('﻿', '').split('\r\n');
      expect(lines[0]).toBe(
        'place_id,place,dataset,indicator,period,value,unit,flag,flag_meaning,value_label,note',
      );
      expect(lines).toContain('XX1,North,xx-income,income,2024,1200,EUR,p,provisional,,');
      expect(lines.filter((l) => !l.startsWith('#'))).toHaveLength(6);
      expect(lines.some((l) => l.startsWith('#,"Dataset “Income by region”'))).toBe(true);
      expect(lines.some((l) => l.includes('attribution: “Source: Test office”'))).toBe(true);
      expect(lines.at(-1)).toContain('is not affiliated with or endorsed by the data publishers');
    } finally {
      vi.restoreAllMocks();
    }
  });

  it('lists the places inside the country, one table per level, and compares the country with nothing', async () => {
    const { el } = await open('XX');
    expect(text(el.querySelector('h1'))).toBe('Testland');
    expect(el.querySelector('.parent')).toBeNull();
    const table = el.querySelector('lx-place-children-table')!;
    expect(text(table.querySelector('caption'))).toBe('Regions in Testland');
    expect([...table.querySelectorAll('a')].map((a) => a.getAttribute('href'))).toEqual([
      '/places/XX1',
      '/places/XX2',
    ]);
    const cells = [...rowOf(el, 'Population').querySelectorAll('td')].map(text);
    expect(cells[2]).toBe('–');
    expect(cells[3]).toBe('–');
    expect(el.querySelectorAll('.stand-out li')).toHaveLength(0);
  });

  it('opens the current place for a former id and rewrites the address', async () => {
    const navigate = vi.spyOn(Router.prototype, 'navigate').mockResolvedValue(true);
    try {
      const { el } = await open('XX9');
      expect(text(el.querySelector('h1'))).toBe('North');
      expect(navigate).toHaveBeenCalledWith(['/places', 'XX1'], {
        replaceUrl: true,
        queryParamsHandling: 'preserve',
        preserveFragment: true,
      });
    } finally {
      vi.restoreAllMocks();
    }
  });

  it('says so for an unknown place', async () => {
    const { el } = await open('NOPE');
    expect(text(el.querySelector('h1'))).toBe('Place not found');
    expect(text(el)).toContain('“NOPE” is not one of the published places.');
  });

  it('without place files for the level, says so in words and links to the maps', async () => {
    const { el } = await open('XX1', testCatalog(), new PlaceSource(testCatalog()));
    expect(text(el.querySelector('h1'))).toBe('North');
    const notice = el.querySelector('.notice')!;
    expect(text(notice.querySelector('h2'))).toBe('Values not summarised here yet');
    expect([...notice.querySelectorAll('a')].map((a) => [text(a), a.getAttribute('href')])).toEqual(
      [
        ['Open North on God’s Eye', '/gods-eye?place=XX1'],
        [
          'Open North in Explore',
          '/explore?dataset=xx-population&indicator=population&level=nuts3&place=XX1',
        ],
      ],
    );
    expect(el.querySelector('.values-table')).toBeNull();
  });

  it('says so when the listed file fails to load', async () => {
    const catalog = placeCatalog();
    const { el } = await open('XX1', catalog, new PlaceSource(catalog, undefined, true));
    expect(text(el.querySelector('[role="alert"]'))).toContain(
      'The values of this place could not be loaded.',
    );
    expect(el.querySelector('.values-table')).toBeNull();
  });

  describe('sections (wave 15)', () => {
    const sectionOf = (el: HTMLElement, id: string) =>
      el.querySelector<HTMLElement>(`section[aria-labelledby="place-category-${id}"]`)!;

    it('groups values by top-level category, child categories as sub-headings, each with its sources', async () => {
      const { el } = await open('XX1', sectionsCatalog(), new SectionsSource());
      expect([...el.querySelectorAll('.category-head h2')].map(text)).toEqual([
        'Economy',
        'Demographics',
        'Health',
      ]);
      expect([...el.querySelectorAll('.subsection h3')].map(text)).toEqual([
        'Public money',
        'Society',
      ]);
      const economy = sectionOf(el, 'economy');
      expect(
        economy
          .querySelector('.subsection h3')
          ?.closest('section')
          ?.getAttribute('aria-labelledby'),
      ).toBe('place-category-public-money');
      expect(text(economy.querySelector('.section-sources'))).toBe(
        'Sources: Source: Test office · CC BY 4.0 (opens in a new tab)',
      );
      // Headings in order: no level skipped.
      const levels = [...el.querySelectorAll('h1, h2, h3, h4')].map((h) => Number(h.tagName[1]));
      levels.forEach((l, i) => expect(l - (levels[i - 1] ?? 0)).toBeLessThanOrEqual(1));
    });

    it('says the money caveat and the sensitivity note once in their section', async () => {
      const { el } = await open('XX1', sectionsCatalog(), new SectionsSource());
      expect([...sectionOf(el, 'economy').querySelectorAll('.section-notes li')].map(text)).toEqual(
        ['Paid in the period', "A programme's money is not a measure of need or of wrongdoing."],
      );
      expect(
        [...sectionOf(el, 'demographics').querySelectorAll('.section-notes li')].map(text),
      ).toEqual(['Self-declared at the census; shown as INS publishes it, not ranked.']);
      expect(sectionOf(el, 'health').querySelector('.section-notes')).toBeNull();
    });

    it('draws the parts of a whole as one full bar and never ranks a sensitive total', async () => {
      const fixture = await openFixture('XX1', sectionsCatalog(), new SectionsSource());
      const el = fixture.nativeElement as HTMLElement;
      const bars = fixture.debugElement.queryAll(By.directive(CompositionBarComponent));
      expect(bars).toHaveLength(1);
      const bar = bars[0].componentInstance as CompositionBarComponent;
      expect(bar.caption()).toBe('Population, census (2021)');
      expect(bar.total()).toBe(100);
      expect(bar.parts()).toEqual([
        { id: 'group_0', label: 'Group A', value: 60 },
        { id: 'group_1', label: 'Group B', value: 30 },
        { id: 'group_2', label: 'Not declared', value: 10 },
      ]);
      expect(text(el.querySelector('.composition lx-composition-bar figcaption'))).toBe(
        'Population, census (2021)',
      );
      // One row for the total, none for the parts.
      expect(rowOf(el, 'Group A')).toBeUndefined();
      const total = [...rowOf(el, 'Population, census').querySelectorAll('td')].map(text);
      expect(total[0]).toBe('100 people');
      expect(total[2]).toBe('–');
      expect(total[3]).toBe('–');
    });

    it('shows a county value on a municipality’s page as the county’s, with its source and a link', async () => {
      const { el } = await open(LAU_ID, sectionsCatalog(), new SectionsSource());
      expect([...el.querySelectorAll('.category-head h2')].map(text)).toEqual([
        'Economy',
        'Demographics',
        'Health',
        'Civic life',
      ]);
      const grants = rowOf(el, 'Grants paid');
      expect(text(grants.querySelector('.from'))).toBe('North’s value');
      expect(grants.querySelector('.from a')?.getAttribute('href')).toBe('/places/XX1');
      expect(text(grants.querySelector('.from-sources'))).toBe(
        'Source: Test office · CC BY 4.0 (opens in a new tab)',
      );
      const cells = [...grants.querySelectorAll('td')].map(text);
      expect(cells[0]).toBe('7,000 lei');
      // Not the place's own: never compared or ranked as it.
      expect(cells[2]).toBe('–');
      expect(cells[3]).toBe('–');
      // The map link opens the county on the map.
      expect(
        grants.querySelector('a[aria-label="Show Grants paid on the map"]')?.getAttribute('href'),
      ).toBe('/explore?dataset=xx-grants&indicator=grants_paid&level=nuts3&period=2024&place=XX1');
      // The place's own values are not labelled.
      expect(rowOf(el, 'Population, census').querySelector('.from')).toBeNull();
      // The county's sources are in the page's sources.
      expect(text(el.querySelector('section[aria-labelledby="place-sources"]'))).toContain(
        'Source: Test office',
      );
    });

    it('shows a categorical value by its label, its earlier values in words, never a rank', async () => {
      const { el } = await open(LAU_ID, sectionsCatalog(), new SectionsSource());
      const party = [...rowOf(el, "Mayor's party").querySelectorAll('td')].map(text);
      expect(party[0]).toBe('Party B');
      expect(party[2]).toBe('–');
      expect(party[3]).toBe('–');
      expect(party[4]).toBe('2020: Party A · 2024: Party B');
      expect(text(sectionOf(el, 'civic').querySelector('.section-notes'))).toBe(
        'Election data; shown in neutral colours, not ranked.',
      );
    });

    it('says so when the county’s file fails to load and keeps the place’s own values', async () => {
      const { el } = await open(LAU_ID, sectionsCatalog(), new SectionsSource(['XX1']));
      expect(text(el.querySelector('[role="alert"]'))).toBe(
        'The values of North could not be loaded.',
      );
      expect(rowOf(el, 'Grants paid')).toBeUndefined();
      expect(rowOf(el, 'Population, census')).toBeDefined();
    });

    it('lists the two-source checks that list the place, with both sources, periods and why they differ', async () => {
      const { el } = await open('XX2', sectionsCatalog(), new SectionsSource(), 'data');
      const section = el.querySelector('section[aria-labelledby="place-two-sources"]')!;
      expect(section.closest('[data-tab-panel="data"]')?.hasAttribute('hidden')).toBe(false);
      expect(text(section.querySelector('h2'))).toBe('Two sources');
      expect(text(section.querySelector('h3'))).toBe('Schools: the register and the map');
      const sides = [...section.querySelectorAll('dd')].map(text);
      expect(sides[0]).toBe(
        'Population by region, Population: 0 people (2024) Source: Test office · CC BY 4.0 (opens in a new tab)',
      );
      expect(sides[1]).toBe(
        'Mapped schools, Schools mapped + Kindergartens mapped: 4 schools (2026) Source: Test office · CC BY 4.0 (opens in a new tab)',
      );
      expect([...section.querySelectorAll('.found')].map(text)).toEqual([
        'Source B counts more here than source A.',
        'Source B counts some here and source A none.',
      ]);
      expect(text(section.querySelector('.why'))).toBe(
        'Why they differ: The two sources differ here: scope and date.',
      );
      expect(
        [...section.querySelectorAll('a')]
          .find((a) => text(a) === 'This check for every place')
          ?.getAttribute('href'),
      ).toBe('/admin#xx-schools');
    });

    it('builds a tab only once it is opened, then keeps it', async () => {
      const fixture = await openFixture('XX2', sectionsCatalog(), undefined, undefined, {
        everyTab: false,
      });
      const el = fixture.nativeElement as HTMLElement;
      const panel = (id: string) => el.querySelector(`[data-tab-panel="${id}"]`);
      const category = el.querySelector('[data-tab-panel]:not([data-tab-panel="overview"])');
      const id = category?.getAttribute('data-tab-panel') ?? '';
      expect(id).not.toBe('');
      expect(panel(id)?.children.length).toBe(0);
      fixture.componentRef.setInput('tab', id);
      await fixture.whenStable();
      expect(panel(id)?.children.length).toBeGreaterThan(0);
      fixture.componentRef.setInput('tab', undefined);
      await fixture.whenStable();
      expect(panel(id)?.children.length).toBeGreaterThan(0);
    });

    it('loads checks.json only when the Data and sources tab opens (owner Q5, wave 16)', async () => {
      const source = new SectionsSource();
      const checks = vi.spyOn(source, 'checks');
      const fixture = await openFixture('XX2', sectionsCatalog(), source, undefined, {
        everyTab: false,
      });
      const el = fixture.nativeElement as HTMLElement;
      expect(checks).not.toHaveBeenCalled();
      expect(el.querySelector('section[aria-labelledby="place-two-sources"]')).toBeNull();
      fixture.componentRef.setInput('tab', 'data');
      await fixture.whenStable();
      fixture.detectChanges();
      expect(checks).toHaveBeenCalledTimes(1);
      expect(text(el.querySelector('section[aria-labelledby="place-two-sources"] h2'))).toBe(
        'Two sources',
      );
    });

    it('prints the open tab only, with the credits where the tab does not show them', async () => {
      const source = new SectionsSource();
      const checks = vi.spyOn(source, 'checks');
      const fixture = await openFixture('XX2', sectionsCatalog(), source, undefined, {
        everyTab: false,
      });
      const el = fixture.nativeElement as HTMLElement;
      const category = el
        .querySelector(
          '[data-tab-panel]:not([data-tab-panel="overview"], [data-tab-panel="stand-out"])',
        )!
        .getAttribute('data-tab-panel')!;
      const credits = () => el.querySelector('.print-colophon lx-source-attribution');
      window.dispatchEvent(new Event('beforeprint'));
      await fixture.whenStable();
      expect(el.querySelector(`[data-tab-panel="${category}"]`)?.children.length).toBe(0);
      expect(checks).not.toHaveBeenCalled();
      expect(text(credits())).toContain('Test office');
      // A category's section and the Data tab name their sources themselves.
      for (const tab of [category, 'data']) {
        fixture.componentRef.setInput('tab', tab);
        await fixture.whenStable();
        expect(credits()).toBeNull();
        expect(text(el.querySelector(`[data-tab-panel="${tab}"]`))).toContain('Test office');
      }
    });

    it('has no Two sources section where no check lists the place', async () => {
      const { el } = await open('XX1', sectionsCatalog(), new SectionsSource());
      expect(el.querySelector('section[aria-labelledby="place-two-sources"]')).toBeNull();
    });
  });

  describe('Similar places (ADR-0147)', () => {
    /** Northville’s level has the traits: the tab is there, whatever its file says. */
    const withPeers = () =>
      withContent(new SectionsSource(), {
        views: [
          {
            id: 'similar-places',
            figures: ['total', 'group_0'].map((indicatorId) => ({
              id: indicatorId.replace('_', '-'),
              group: 'trait',
              refs: [{ datasetId: 'xx-identity', indicatorId }],
            })),
          },
        ],
      });
    const tabs = (el: HTMLElement) =>
      [...el.querySelectorAll('[data-testid="place-tabs"] a[data-tab]')].map((a) =>
        a.getAttribute('data-tab'),
      );

    it('has its tab at the level of the peers file, with the places that started alike', async () => {
      const source = withPeers();
      const peers = vi.spyOn(source, 'peers');
      const fixture = await openFixture(LAU_ID, sectionsCatalog(), source, undefined, {
        everyTab: false,
      });
      const el = fixture.nativeElement as HTMLElement;
      expect(tabs(el)).toContain('similar');
      expect(el.querySelector('[data-tab-panel="around"] lx-place-twins')).toBeNull();
      // The file loads when the tab opens.
      expect(peers).not.toHaveBeenCalled();
      fixture.componentRef.setInput('tab', 'similar');
      await fixture.whenStable();
      expect(peers).toHaveBeenCalledTimes(1);
      expect(el.querySelector('[data-tab-panel="similar"] lx-place-twins')).not.toBeNull();
    });

    it('opens it from an old link to the places that started alike', async () => {
      const fixture = await openFixture(LAU_ID, sectionsCatalog(), withPeers(), 'around', {
        everyTab: false,
      });
      const el = fixture.nativeElement as HTMLElement;
      const active = () => el.querySelector('#place-tab-panels')?.getAttribute('data-active-tab');
      expect(active()).toBe('around');
      fixture.componentRef.setInput('twins', '1');
      await fixture.whenStable();
      expect(active()).toBe('similar');
    });

    it('has none on a level without the file, where they stay on Around', async () => {
      const { el } = await open('XX1', sectionsCatalog(), new SectionsSource());
      expect(tabs(el)).not.toContain('similar');
      expect(el.querySelector('[data-tab-panel="around"] lx-place-twins')).not.toBeNull();
    });
  });
});
