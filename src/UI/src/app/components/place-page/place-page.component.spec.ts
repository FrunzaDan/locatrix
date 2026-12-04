import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { map, Observable, throwError } from 'rxjs';
import { Catalog } from '../../interfaces/catalog';
import { GeoLevel, GeographyArtifact } from '../../interfaces/geography';
import { PlaceArtifact } from '../../interfaces/place';
import { LocatrixDataSource } from '../../services/data-source.service';
import { FakeDataSource, provideFakeData, testCatalog } from '../../testing/fake-data-source';
import { placeCatalog } from '../../testing/place-fixture';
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

async function open(
  id: string,
  catalog: Catalog = placeCatalog(),
  source: FakeDataSource = new PlaceSource(catalog),
): Promise<{ el: HTMLElement; router: Router }> {
  TestBed.configureTestingModule({
    providers: [
      ...provideFakeData(catalog),
      { provide: LocatrixDataSource, useValue: source },
      provideRouter([]),
    ],
  });
  const router = TestBed.inject(Router);
  const fixture = TestBed.createComponent(PlacePageComponent);
  fixture.componentRef.setInput('id', id);
  await fixture.whenStable();
  return { el: fixture.nativeElement as HTMLElement, router };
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
    expect(text(el.querySelector('.parent'))).toBe('Part of Testland (country)');
    expect(el.querySelector('.parent a')?.getAttribute('href')).toBe('/places/XX');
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
    expect(cells[3]).toContain('Better than 100% of regions');
    expect(text(income.querySelector('lx-sparkline'))).toBe('2022: 900 EUR → 2024: 1,200 EUR');
    expect(
      income
        .querySelector('a[aria-label="Show Income per person on the map"]')
        ?.getAttribute('href'),
    ).toBe('/explore?dataset=xx-income&indicator=income&level=nuts3&place=XX1&period=2024');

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
      expect(lines[0]).toBe('place_id,place,dataset,indicator,period,value,unit,flag,flag_meaning');
      expect(lines).toContain('XX1,North,xx-income,income,2024,1200,EUR,p,provisional');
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
});
