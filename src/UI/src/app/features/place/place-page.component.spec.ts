import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter, Router } from '@angular/router';
import { map, Observable, of, throwError } from 'rxjs';
import { Catalog } from '../../interfaces/catalog';
import { GeoLevel, GeographyArtifact } from '../../interfaces/geography';
import { PlaceArtifact } from '../../interfaces/place';
import { LocatrixDataSource } from '../../core/data/data-source.service';
import { FakeDataSource, provideFakeData, testCatalog } from '../../testing/fake-data-source';
import { placeCatalog } from '../../testing/place-fixture';
import {
  lauEntity,
  LAU_ID,
  sectionsCatalog,
  sectionsPlaceFile,
} from '../../testing/place-sections-fixture';
import { TEST_CHECKS } from '../../testing/test-checks';
import { ChecksArtifact } from '../../interfaces/checks';
import { CompositionBarComponent } from '../../shared/ui/composition-bar/composition-bar.component';
import { PlacePageComponent } from './place-page.component';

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
  await fixture.whenStable();
  return fixture;
}

async function open(
  id: string,
  catalog: Catalog = placeCatalog(),
  source: FakeDataSource = new PlaceSource(catalog),
): Promise<{ el: HTMLElement; router: Router }> {
  const fixture = await openFixture(id, catalog, source);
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
  it('shows the header, headline values and every value by category in catalog order', async () => {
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
    expect(el.querySelector('lx-section-nav a[href="#place-headlines"]')).not.toBeNull();
    expect(el.querySelector('lx-copy-link')).not.toBeNull();
    const map = [...el.querySelectorAll('a')].find((a) => text(a) === 'Show on map');
    expect(map?.getAttribute('href')).toBe('/gods-eye?place=XX1');
    const explore = [...el.querySelectorAll('.header-actions a')].find(
      (a) => text(a) === 'Explore',
    );
    expect(explore?.getAttribute('href')).toBe(
      '/explore?dataset=xx-population&indicator=population&level=nuts3&place=XX1',
    );

    // The catalog's featured indicator (population) with the place's value.
    expect(text(el.querySelector('lx-kpi-card'))).toContain('100 people');

    expect([...el.querySelectorAll('.values h3')].map(text)).toEqual([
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
    expect(text(income.querySelector('lx-sparkline'))).toBe('2022: 900 EUR → 2024: 1,200 EUR');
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

  it('lists the neighbours, the data gaps and the sources, and links the published file', async () => {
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
    const json = [...el.querySelectorAll('a')].find((a) => text(a).includes('Published file'));
    expect(json?.getAttribute('href')).toBe('data/places/XX/nuts3/XX2.json');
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
    const items = [...el.querySelectorAll('.stand-out li')];
    expect(items.map(text)).toEqual([
      expect.stringContaining('Income per person: 1,200 EUR'),
      expect.stringContaining('Population: 100 people'),
      expect.stringContaining('Doctors: 42 people'),
    ]);
    expect(text(items[0])).toContain(
      'Better than 97.4% of regions (2nd best of 40). See all places on the map',
    );
    expect(items[0].querySelector('.lx-verdict-better')).not.toBeNull();
    expect(text(items[1])).toContain('Lower than 97.4% of regions (39th highest of 40)');
    expect(items[1].querySelector('.lx-verdict-lower')).not.toBeNull();
    expect(el.querySelector('.stand-out .lx-verdict-worse')).toBeNull();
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
      });
    } finally {
      vi.restoreAllMocks();
    }
  });

  it('says so for an unknown place', async () => {
    const { el } = await open('NOPE');
    expect(text(el.querySelector('h1'))).toBe('Place not found');
    expect(text(el)).toContain('“NOPE” is not a place in the published geography.');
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
      expect([...el.querySelectorAll('.values h3')].map(text)).toEqual([
        'Economy',
        'Demographics',
        'Health',
      ]);
      expect([...el.querySelectorAll('.values h4')].map(text)).toEqual(['Public money', 'Society']);
      const economy = sectionOf(el, 'economy');
      expect(economy.querySelector('h4')?.closest('section')?.getAttribute('aria-labelledby')).toBe(
        'place-category-public-money',
      );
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
      ).toEqual(['Self-declared at the census; shown in full, not ranked.']);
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
      expect([...el.querySelectorAll('.values h3')].map(text)).toEqual([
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
      // The place's own values are not labelled, and the county's never are its headline value.
      expect(rowOf(el, 'Population, census').querySelector('.from')).toBeNull();
      expect(el.querySelector('lx-kpi-card')).toBeNull();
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
        'An election result; shown in neutral colours, not ranked.',
      );
    });

    it('says so when the county’s file fails to load and keeps the place’s own values', async () => {
      const { el } = await open(LAU_ID, sectionsCatalog(), new SectionsSource(['XX1']));
      expect(text(el.querySelector('.values [role="alert"]'))).toBe(
        'The values of North could not be loaded.',
      );
      expect(rowOf(el, 'Grants paid')).toBeUndefined();
      expect(rowOf(el, 'Population, census')).toBeDefined();
    });

    it('lists the two-source checks that list the place, with both sources, periods and why they differ', async () => {
      const { el } = await open('XX2', sectionsCatalog(), new SectionsSource());
      const section = el.querySelector('section[aria-labelledby="place-two-sources"]')!;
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

    it('loads checks.json only when the Two sources anchor comes into view (owner Q5, wave 16)', async () => {
      const watchers: { send: (isIntersecting: boolean) => void; target?: Element }[] = [];
      vi.stubGlobal(
        'IntersectionObserver',
        class {
          private readonly watcher: (typeof watchers)[number];
          constructor(callback: (entries: { isIntersecting: boolean }[]) => void) {
            this.watcher = { send: (isIntersecting) => callback([{ isIntersecting }]) };
            watchers.push(this.watcher);
          }
          observe(target: Element) {
            this.watcher.target = target;
          }
          disconnect() {
            this.watcher.send = () => undefined;
          }
        },
      );
      try {
        const source = new SectionsSource();
        const checks = vi.spyOn(source, 'checks');
        const fixture = await openFixture('XX2', sectionsCatalog(), source);
        fixture.detectChanges();
        await fixture.whenStable();
        const el = fixture.nativeElement as HTMLElement;
        expect(checks).not.toHaveBeenCalled();
        expect(el.querySelector('section[aria-labelledby="place-two-sources"]')).toBeNull();
        const watcher = watchers.find((w) => w.target?.classList.contains('checks-anchor'));
        expect(watcher).toBeDefined();
        watcher!.send(true);
        await fixture.whenStable();
        fixture.detectChanges();
        expect(checks).toHaveBeenCalledTimes(1);
        expect(text(el.querySelector('section[aria-labelledby="place-two-sources"] h2'))).toBe(
          'Two sources',
        );
      } finally {
        vi.unstubAllGlobals();
      }
    });

    it('loads checks.json when printing starts, before the section was scrolled to', async () => {
      vi.stubGlobal(
        'IntersectionObserver',
        class {
          observe(): void {
            return undefined;
          }
          disconnect(): void {
            return undefined;
          }
        },
      );
      try {
        const source = new SectionsSource();
        const checks = vi.spyOn(source, 'checks');
        const fixture = await openFixture('XX2', sectionsCatalog(), source);
        fixture.detectChanges();
        await fixture.whenStable();
        expect(checks).not.toHaveBeenCalled();
        window.dispatchEvent(new Event('beforeprint'));
        await fixture.whenStable();
        fixture.detectChanges();
        expect(checks).toHaveBeenCalledTimes(1);
        const el = fixture.nativeElement as HTMLElement;
        expect(el.querySelector('section[aria-labelledby="place-two-sources"]')).not.toBeNull();
      } finally {
        vi.unstubAllGlobals();
      }
    });

    it('asks for the checks on Ctrl+P too (a browser prints the page as it is)', async () => {
      vi.stubGlobal(
        'IntersectionObserver',
        class {
          observe(): void {
            return undefined;
          }
          disconnect(): void {
            return undefined;
          }
        },
      );
      try {
        const source = new SectionsSource();
        const checks = vi.spyOn(source, 'checks');
        const fixture = await openFixture('XX2', sectionsCatalog(), source);
        fixture.detectChanges();
        await fixture.whenStable();
        expect(checks).not.toHaveBeenCalled();
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'p', ctrlKey: true }));
        await fixture.whenStable();
        fixture.detectChanges();
        expect(checks).toHaveBeenCalledTimes(1);
        const el = fixture.nativeElement as HTMLElement;
        expect(el.querySelector('section[aria-labelledby="place-two-sources"]')).not.toBeNull();
      } finally {
        vi.unstubAllGlobals();
      }
    });

    it('has no Two sources section where no check lists the place', async () => {
      const { el } = await open('XX1', sectionsCatalog(), new SectionsSource());
      expect(el.querySelector('section[aria-labelledby="place-two-sources"]')).toBeNull();
    });
  });
});
