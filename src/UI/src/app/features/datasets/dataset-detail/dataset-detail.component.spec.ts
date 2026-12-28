import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { Observable, of, Subject } from 'rxjs';
import { BuildFreshness, BuildReport } from '../../../interfaces/build-report';
import { Licence } from '../../../interfaces/catalog';
import { ObservationsArtifact } from '../../../interfaces/observations';
import { LocatrixDataSource } from '../../../core/data/data-source.service';
import {
  FakeDataSource,
  provideFakeData,
  testCatalog,
  testDataset,
} from '../../../testing/fake-data-source';
import { EXCEL_ROW_LIMIT } from '../../../shared/export/export.constants';
import { PageTabsService } from '../../../core/stores/page-tabs.service';
import { DatasetDetailComponent } from './dataset-detail.component';

const odbl: Licence = {
  id: 'ODbL-1.0',
  name: 'Open Database License 1.0',
  url: 'https://opendatacommons.org/licenses/odbl/1-0/',
  commercialUse: 'allowed',
};

/** A dataset under its own licence (ODbL), with one value summed by the app for the country. */
const dataset = testDataset({
  licence: odbl,
  observationCount: 3, // the three rows FakeDataSource publishes

  indicators: [{ ...testDataset().indicators[0], derivedLevels: ['country'] }],
});

describe('DatasetDetailComponent downloads', () => {
  async function download(
    button: string,
    excelRows?: number,
    inspect?: (el: HTMLElement) => void,
    listed = dataset,
  ): Promise<{ name: string; text: string; error: string }> {
    TestBed.configureTestingModule({
      providers: [
        ...provideFakeData(),
        { provide: LocatrixDataSource, useValue: new FakeDataSource(testCatalog([listed])) },
        provideRouter([]),
        ...(excelRows ? [{ provide: EXCEL_ROW_LIMIT, useValue: excelRows }] : []),
      ],
    });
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
      const fixture = TestBed.createComponent(DatasetDetailComponent);
      fixture.componentRef.setInput('id', dataset.id);
      await fixture.whenStable();
      const el = fixture.nativeElement as HTMLElement;
      inspect?.(el);
      [...el.querySelectorAll<HTMLButtonElement>('.header-actions button, .excel-parts button')]
        .find((b) => b.textContent?.trim().endsWith(button))!
        .click();
      await fixture.whenStable();
      await new Promise((resolve) => setTimeout(resolve));
      fixture.detectChanges();
      return {
        name: names[0],
        text: blobs[0] ? (await blobs[0].text()).replace('\uFEFF', '') : '',
        error: el.querySelector('.error')?.textContent ?? '',
      };
    } finally {
      vi.restoreAllMocks();
    }
  }

  it('adds the title, sources, licences and disclaimer the page shows to the JSON, before the rows', async () => {
    const { name, text } = await download('JSON');
    expect(name).toBe('xx-population-20260101-abcdef12.json');
    const file = JSON.parse(text) as Record<string, unknown>;
    expect(Object.keys(file)).toEqual([
      'datasetId',
      'version',
      'title',
      'attribution',
      'licence',
      'sources',
      'contents',
      'disclaimer',
      'columns',
      'rows',
    ]);
    expect(file['title']).toBe('Population by region');
    expect(file['attribution']).toBe('Source: Test office');
    expect(file['licence']).toEqual({ id: odbl.id, name: odbl.name, url: odbl.url });
    expect(file['sources']).toEqual([
      expect.objectContaining({
        name: 'Test statistics',
        publisher: 'Test office',
        attribution: 'Source: Test office',
        licence: expect.objectContaining({ name: 'CC BY 4.0', commercialUse: 'allowed' }),
      }),
    ]);
    expect(file['contents']).toEqual([
      expect.objectContaining({
        computed: ['Population: Country values computed by Clar as sums of smaller areas'],
      }),
    ]);
    expect(file['disclaimer']).toContain('Clar is not affiliated with or endorsed');
    expect(file['rows']).toHaveLength(3);
  });

  it('ends the CSV with the dataset’s licence, each source, computed values and the disclaimer', async () => {
    const { text } = await download('CSV');
    const lines = text.split('\r\n');
    expect(lines[0]).toBe(
      'indicator,geo_id,geo_name,geo_level,period,value,unit,flag,flag_meaning',
    );
    const notes = lines.filter((l) => l.startsWith('#,'));
    expect(lines.length - notes.length).toBe(4); // header + three values
    expect(notes[0]).toContain('licence of this data: Open Database License 1.0');
    expect(notes[1]).toContain('attribution: “Source: Test office”; licence: CC BY 4.0');
    expect(notes[2]).toContain('Population: Country values computed by Clar');
    expect(notes[3]).toContain('Data are provided as is by their publishers');
  });

  it('says nothing about Excel when the CSV fits', async () => {
    let warned = true;
    await download('CSV', undefined, (el) => (warned = !!el.querySelector('.excel-note')));
    expect(warned).toBe(false);
  });

  it('warns next to the CSV button when Excel cannot open it, and offers parts that each carry the notes', async () => {
    // Header + 3 values + 4 notes = 8 rows; with a limit of 7 each part holds one value (+ its part note).
    let warning = '';
    let describedBy: string | null = null;
    let parts: string[] = [];
    const { name, text } = await download('Part 2 of 3', 7, (el) => {
      warning = el.querySelector('#csv-excel-warning')?.textContent ?? '';
      describedBy = [...el.querySelectorAll('.header-actions button')]
        .find((b) => b.textContent?.includes('CSV'))!
        .getAttribute('aria-describedby');
      parts = [...el.querySelectorAll('.excel-parts button')].map(
        (b) => b.getAttribute('aria-label') ?? '',
      );
    });
    expect(describedBy).toBe('csv-excel-warning');
    expect(warning.replace(/\s+/g, ' ')).toContain(
      'The CSV has 8 rows with its header and notes. Excel opens at most 7 rows',
    );
    expect(parts).toHaveLength(3);
    expect(parts[1]).toBe('CSV part 2 of 3, rows 2 to 2');
    expect(name).toBe('xx-population-20260101-abcdef12-part-2-of-3.csv');
    const lines = text.split('\r\n');
    expect(lines.length).toBeLessThanOrEqual(7);
    expect(lines[0]).toBe(
      'indicator,geo_id,geo_name,geo_level,period,value,unit,flag,flag_meaning',
    );
    expect(lines.filter((l) => !l.startsWith('#'))).toHaveLength(2); // header + one value
    expect(lines[2]).toContain('Part 2 of 3: data rows 2–2 of 3');
    expect(lines.at(-1)).toContain('Data are provided as is by their publishers');
  });

  it('reports, instead of writing a wrong part, when the loaded rows do not match the catalog', async () => {
    const listed = testDataset({ ...dataset, observationCount: 6 });
    const { name, error } = await download('Part 2 of 6', 7, undefined, listed);
    expect(name).toBeUndefined();
    expect(error).toContain('The dataset has 3 rows, not the 6 the catalog lists');
  });
});

describe('DatasetDetailComponent when its dataset changes', () => {
  /** Values that arrive when the test says so. */
  class Slow extends FakeDataSource {
    readonly answers: Subject<ObservationsArtifact>[] = [];
    override observations(): Observable<ObservationsArtifact> {
      const answer = new Subject<ObservationsArtifact>();
      this.answers.push(answer);
      return answer;
    }
  }
  const other = testDataset({
    id: 'xx-other',
    title: 'Something else',
    indicators: [{ ...dataset.indicators[0], id: 'other', unit: 'metres' }],
  });

  async function render() {
    const source = new Slow(testCatalog([dataset, other]));
    TestBed.configureTestingModule({
      providers: [
        ...provideFakeData(),
        { provide: LocatrixDataSource, useValue: source },
        provideRouter([]),
      ],
    });
    const fixture = TestBed.createComponent(DatasetDetailComponent);
    fixture.componentRef.setInput('tab', 'details'); // the Overview would ask for the values too
    fixture.componentRef.setInput('id', dataset.id);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const csv = () =>
      [...el.querySelectorAll<HTMLButtonElement>('.header-actions button')].find(
        (b) => b.textContent?.trim() === 'CSV',
      )!;
    const settle = async () => {
      await new Promise((resolve) => setTimeout(resolve));
      await fixture.whenStable();
    };
    return { source, fixture, el, csv, settle };
  }

  afterEach(() => vi.restoreAllMocks());

  it('writes the file of the dataset asked for, and leaves the new page alone', async () => {
    const names: string[] = [];
    const blobs: Blob[] = [];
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
    const { source, fixture, csv, settle } = await render();
    csv().click();
    await fixture.whenStable();
    expect(csv().disabled).toBe(true);
    fixture.componentRef.setInput('id', other.id);
    await fixture.whenStable();
    expect(csv().disabled).toBe(false);
    source.answers[0].next({
      datasetId: dataset.id,
      version: dataset.version,
      columns: ['indicator', 'geo', 'period', 'value'],
      rows: [['population', 'XX', '2024', 300]],
    });
    source.answers[0].complete();
    await settle();
    expect(names).toEqual([`${dataset.id}-${dataset.version}.csv`]);
    const unit = dataset.indicators[0].unit;
    expect((await blobs[0].text()).split('\r\n')[1]).toBe(
      `population,XX,Testland,country,2024,300,${unit},,`,
    );
  });

  it('does not carry an error over to the next dataset', async () => {
    const { source, fixture, el, csv, settle } = await render();
    csv().click();
    await fixture.whenStable();
    source.answers[0].error(new Error('offline'));
    await settle();
    expect(el.querySelector('.error')).not.toBeNull();
    fixture.componentRef.setInput('id', other.id);
    await fixture.whenStable();
    expect(el.querySelector('.error')).toBeNull();
  });

  it('keeps the Overview’s choice in the address, and through its tabs', async () => {
    const { fixture } = await render();
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const page = fixture.componentInstance as unknown as {
      setView(query: Record<string, string | null>): void;
    };
    page.setView({ indicator: 'population', level: null });
    expect(navigate).toHaveBeenCalledWith(
      [],
      expect.objectContaining({
        queryParams: { indicator: 'population', level: null },
        queryParamsHandling: 'merge',
        replaceUrl: true,
      }),
    );
    fixture.componentRef.setInput('indicator', 'population');
    await fixture.whenStable();
    expect(TestBed.inject(PageTabsService).tabs()[1].link.queryParams).toMatchObject({
      indicator: 'population',
      tab: 'indicators',
    });
  });
});

describe('DatasetDetailComponent freshness', () => {
  async function overview(
    source: FakeDataSource,
    tab?: string,
  ): Promise<Record<string, string | undefined>> {
    TestBed.configureTestingModule({
      providers: [
        ...provideFakeData(),
        { provide: LocatrixDataSource, useValue: source },
        provideRouter([]),
      ],
    });
    const fixture = TestBed.createComponent(DatasetDetailComponent);
    fixture.componentRef.setInput('id', dataset.id);
    if (tab) {
      fixture.componentRef.setInput('tab', tab);
    }
    await fixture.whenStable();
    fixture.detectChanges();
    return Object.fromEntries(
      [...(fixture.nativeElement as HTMLElement).querySelectorAll('.meta > div')].map((d) => [
        d.querySelector('dt')?.textContent?.trim(),
        d.querySelector('dd')?.textContent?.trim(),
      ]),
    );
  }

  it("lists each indicator's description from the details (ADR-0044, 2026-12-04 amendment)", async () => {
    TestBed.configureTestingModule({
      providers: [
        ...provideFakeData(),
        { provide: LocatrixDataSource, useValue: new FakeDataSource(testCatalog([dataset])) },
        provideRouter([]),
      ],
    });
    const fixture = TestBed.createComponent(DatasetDetailComponent);
    fixture.componentRef.setInput('id', dataset.id);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('td lx-indicator-description')?.textContent?.trim()).toBe(
      'Residents on 1 January.',
    );
  });

  it('says when the dataset last changed, from its version, and omits a check that never ran', async () => {
    const facts = await overview(new FakeDataSource(testCatalog([dataset])));
    expect(facts['Last changed']).toBe('1 Jan 2026');
    expect(facts['Last checked']).toBeUndefined();
  });

  it('says when build --changed last checked the sources', async () => {
    class Checked extends FakeDataSource {
      override freshness(): Observable<BuildFreshness> {
        return of({ schemaVersion: 5, checkedAt: { [dataset.id]: '2026-12-03T12:00:00Z' } });
      }
      // The dates come from their own small file: the whole report is never downloaded for them.
      override buildReport(): Observable<BuildReport> {
        throw new Error('The build report was asked for.');
      }
    }
    expect((await overview(new Checked(testCatalog([dataset])), 'details'))['Last checked']).toBe(
      '03 Dec 2026',
    );
  });

  it('loads the dates of the checks only once the Details tab is open', async () => {
    let asked = 0;
    class Counting extends FakeDataSource {
      override freshness(): Observable<BuildFreshness> {
        asked++;
        return super.freshness();
      }
    }
    await overview(new Counting(testCatalog([dataset])));
    expect(asked).toBe(0);
  });
});

describe('DatasetDetailComponent links', () => {
  async function render(tab?: string, id = dataset.id): Promise<HTMLElement> {
    TestBed.configureTestingModule({
      providers: [
        ...provideFakeData(),
        { provide: LocatrixDataSource, useValue: new FakeDataSource(testCatalog([dataset])) },
        provideRouter([]),
      ],
    });
    const fixture = TestBed.createComponent(DatasetDetailComponent);
    fixture.componentRef.setInput('id', id);
    if (tab) {
      fixture.componentRef.setInput('tab', tab);
    }
    for (let i = 0; i < 3; i++) {
      await fixture.whenStable();
      fixture.detectChanges();
    }
    return fixture.nativeElement as HTMLElement;
  }

  it('names the dataset in the browser tab', async () => {
    await render();
    expect(document.title).toBe('Population by region · Clar');
  });

  it('says an unknown id was not found under a title, with a way back to the list', async () => {
    const el = await render(undefined, 'nope');
    expect(el.querySelector('h1')!.textContent).toBe('Dataset not found');
    expect(el.querySelector('.not-found')!.textContent).toContain('“nope” was not found');
    expect(el.querySelector('.not-found a')!.getAttribute('href')).toBe('/datasets');
    expect(document.title).toBe('Dataset not found · Clar');
  });

  it('shows a breadcrumb to the list and the category, and the dataset as the current page', async () => {
    const el = await render();
    const crumbs = [...el.querySelectorAll('.breadcrumb li')].map((li) => li.textContent?.trim());
    expect(crumbs[0]).toBe('Datasets');
    expect(el.querySelector('.breadcrumb [aria-current="page"]')?.textContent).toBe(dataset.title);
    expect(el.querySelector('.breadcrumb a[href^="/datasets?category="]')).not.toBeNull();
  });

  it('gives each indicator row an id for #indicator-<id> and links Explore, God’s Eye and Compare', async () => {
    const el = await render();
    const indicator = dataset.indicators[0].id;
    const row = el.querySelector(`tr#indicator-${indicator}`)!;
    expect(row).not.toBeNull();
    const hrefs = [...row.querySelectorAll('a')].map((a) => a.getAttribute('href') ?? '');
    expect(hrefs.some((h) => h.startsWith('/explore?'))).toBe(true);
    expect(hrefs.some((h) => h.startsWith('/gods-eye?'))).toBe(true);
    expect(hrefs.some((h) => h.startsWith('/analytics?'))).toBe(true);
  });

  it('names the sources near the title, linked to their About entries', async () => {
    const el = await render();
    expect(el.querySelector('lx-source-chip a.source')?.getAttribute('href')).toMatch(
      /^\/about#source-/,
    );
  });

  it('splits the page into tabs named in the address, the Overview first and shown', async () => {
    const el = await render();
    const links = [...el.querySelectorAll<HTMLAnchorElement>('[data-testid="dataset-tabs"] a')];
    expect(links.map((a) => a.textContent?.trim())).toEqual([
      'Overview',
      'Indicators',
      'Sources and licences',
      'Details and provenance',
    ]);
    expect(links[0].getAttribute('aria-current')).toBe('page');
    expect(links[1].getAttribute('href')).toBe('/?tab=indicators');
    const shown = [...el.querySelectorAll<HTMLElement>('[data-tab-panel]')].filter(
      (p) => !p.hidden,
    );
    expect(shown.map((p) => p.dataset['tabPanel'])).toEqual(['overview']);
    expect(el.querySelector('lx-dataset-overview')).not.toBeNull();
  });

  it('shows the tab the address names and keeps the others in the page, hidden', async () => {
    const el = await render('sources');
    const panel = (id: string) => el.querySelector<HTMLElement>(`[data-tab-panel="${id}"]`)!;
    expect(panel('sources').hidden).toBe(false);
    expect(panel('overview').hidden).toBe(true);
    expect(panel('indicators').hidden).toBe(true);
    expect(
      panel('indicators').querySelector(`tr#indicator-${dataset.indicators[0].id}`),
    ).not.toBeNull();
    expect(panel('sources').textContent).toContain('Required attribution');
    expect(panel('details').textContent).toContain('About this dataset');
    expect(
      el.querySelector('[data-testid="dataset-tabs"] a[aria-current="page"]')?.textContent?.trim(),
    ).toBe('Sources and licences');
  });

  it('offers its tabs to the search palette', async () => {
    await render();
    const tabs = TestBed.inject(PageTabsService).tabs();
    expect(tabs.map((t) => t.id)).toEqual(['overview', 'indicators', 'sources', 'details']);
    expect(tabs[3].link).toEqual({
      commands: ['/datasets', dataset.id],
      queryParams: { tab: 'details' },
    });
  });
});
