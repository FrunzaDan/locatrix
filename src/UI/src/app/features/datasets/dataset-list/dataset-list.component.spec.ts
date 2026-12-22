import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Observable, of } from 'rxjs';
import { BuildFreshness, BuildReport } from '../../../interfaces/build-report';
import { LocatrixDataSource } from '../../../core/data/data-source.service';
import {
  FakeDataSource,
  provideFakeData,
  testCatalog,
  testDataset,
} from '../../../testing/fake-data-source';
import { modelledCatalog } from '../../../testing/modelled-data';
import { DatasetListComponent } from './dataset-list.component';

describe('DatasetListComponent', () => {
  async function render(source?: (catalog: ReturnType<typeof testCatalog>) => FakeDataSource) {
    const catalog = testCatalog([
      testDataset(),
      testDataset({
        id: 'xx-jobs',
        title: 'Registered unemployment',
        category: 'Labour market',
        tags: ['jobs'],
      }),
      testDataset({ id: 'xx-broken', title: 'Broken dataset', status: 'failed' }),
    ]);
    await TestBed.configureTestingModule({
      imports: [DatasetListComponent],
      providers: [
        provideRouter([]),
        ...provideFakeData(catalog),
        ...(source ? [{ provide: LocatrixDataSource, useValue: source(catalog) }] : []),
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(DatasetListComponent);
    await fixture.whenStable();
    return fixture;
  }

  const titles = (el: HTMLElement) =>
    [...el.querySelectorAll('.card h2')].map((h) => h.textContent?.trim());

  it('lists published datasets and hides failed ones', async () => {
    const fixture = await render();
    expect(titles(fixture.nativeElement)).toEqual([
      'Population by region',
      'Registered unemployment',
    ]);
  });

  it('names a publisher of several sources once', async () => {
    const fixture = await render((catalog) => {
      const [source] = catalog.sources;
      return new FakeDataSource({
        ...catalog,
        sources: [source, { ...source, id: 'src-2', name: 'Test register' }],
        datasets: [testDataset({ sourceIds: [source.id, 'src-2'] })],
      });
    });
    const footer = (fixture.nativeElement as HTMLElement).querySelector('.card .footer span')!;
    expect(footer.textContent).toBe('Test office');
  });

  it('filters by search text across titles, tags and indicators', async () => {
    const fixture = await render();
    const input = (fixture.nativeElement as HTMLElement).querySelector(
      'input[type="search"]',
    ) as HTMLInputElement;
    input.value = 'jobs';
    input.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    expect(titles(fixture.nativeElement)).toEqual(['Registered unemployment']);
  });

  it('filters by the category the link names, and ignores one the catalog does not list', async () => {
    const fixture = await render();
    fixture.componentRef.setInput('category', 'Labour market');
    await fixture.whenStable();
    expect(titles(fixture.nativeElement)).toEqual(['Registered unemployment']);
    fixture.componentRef.setInput('category', 'Nowhere');
    await fixture.whenStable();
    expect(titles(fixture.nativeElement)).toHaveLength(2);
  });

  it('offers no kind filter while the catalog has no modelled indicator, and ignores kind= then', async () => {
    const fixture = await render();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelectorAll('.filters mat-form-field').length).toBe(2);
    fixture.componentRef.setInput('kind', 'modelled');
    await fixture.whenStable();
    expect(titles(el)).toHaveLength(2);
  });

  it('filters by kind with a catalog that holds a modelled indicator (ADR-0041)', async () => {
    await TestBed.configureTestingModule({
      imports: [DatasetListComponent],
      providers: [provideRouter([]), ...provideFakeData(modelledCatalog())],
    }).compileComponents();
    const fixture = TestBed.createComponent(DatasetListComponent);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelectorAll('.filters mat-form-field').length).toBe(3);
    expect(el.querySelector('.filters')?.textContent).toContain('Kind');
    expect(titles(el)).toEqual(['Population by region', 'Hot days, projected']);
    fixture.componentRef.setInput('kind', 'modelled');
    await fixture.whenStable();
    expect(titles(el)).toEqual(['Hot days, projected']);
    fixture.componentRef.setInput('kind', 'observed');
    await fixture.whenStable();
    expect(titles(el)).toEqual(['Population by region']);
    fixture.componentRef.setInput('kind', 'projected');
    await fixture.whenStable();
    expect(titles(el)).toHaveLength(2);
  });

  const chips = (el: HTMLElement) =>
    [...el.querySelectorAll('.chips .chip')].map((c) => c.textContent?.replace(/\s+/g, ' ').trim());

  it('offers category chips with counts, and a chip filters and shows a clear button', async () => {
    const fixture = await render();
    const el = fixture.nativeElement as HTMLElement;
    document.body.append(el);
    expect(el.querySelector('.clear')).toBeNull();
    const chip = [...el.querySelectorAll<HTMLButtonElement>('.chips .chip')].find((c) =>
      c.textContent?.includes('Labour market'),
    )!;
    expect(chip.textContent).toContain('1');
    chip.click();
    await fixture.whenStable();
    expect(chip.getAttribute('aria-pressed')).toBe('true');
    expect(titles(el)).toEqual(['Registered unemployment']);
    el.querySelector<HTMLButtonElement>('.clear')!.click();
    await fixture.whenStable();
    expect(titles(el)).toHaveLength(2);
    expect(el.querySelector('.clear')).toBeNull();
    expect(chips(el).length).toBeGreaterThan(1);
    // The button is gone: the focus is on the search field.
    expect(document.activeElement).toBe(el.querySelector('input[type="search"]'));
    el.remove();
  });

  it('takes the search words from ?q=, marks them in titles and clears them from the empty state', async () => {
    const fixture = await render();
    const el = fixture.nativeElement as HTMLElement;
    fixture.componentRef.setInput('q', 'unemploy');
    await fixture.whenStable();
    expect(titles(el)).toEqual(['Registered unemployment']);
    expect(el.querySelector('.card h2 mark')?.textContent).toBe('unemploy');
    fixture.componentRef.setInput('q', 'zzz');
    await fixture.whenStable();
    expect(el.querySelector('lx-view-state')).not.toBeNull();
    el.querySelector<HTMLButtonElement>('.empty-clear')!.click();
    await fixture.whenStable();
    expect(titles(el)).toHaveLength(2);
  });

  it('finds and marks words whatever their diacritics: comma below, cedilla or none', async () => {
    const fixture = await render(
      (catalog) =>
        new FakeDataSource({
          ...catalog,
          datasets: [
            ...catalog.datasets,
            testDataset({
              id: 'xx-somaj',
              title: 'Șomajul înregistrat',
              category: 'Labour market',
            }),
          ],
        }),
    );
    const el = fixture.nativeElement as HTMLElement;
    for (const q of ['somaj', 'şomaj', 'ȘOMAJ inregistrat']) {
      fixture.componentRef.setInput('q', q);
      await fixture.whenStable();
      expect(titles(el)).toEqual(['Șomajul înregistrat']);
      expect(el.querySelector('.card h2 mark')?.textContent).toBe('Șomaj');
    }
  });

  const facts = (card: Element) =>
    Object.fromEntries(
      [...card.querySelectorAll('dl > div')].map((d) => [
        d.querySelector('dt')?.textContent?.trim(),
        d.querySelector('dd')?.textContent?.trim(),
      ]),
    );

  it('says when each dataset last changed, and when it was last checked only if it was', async () => {
    class Checked extends FakeDataSource {
      override freshness(): Observable<BuildFreshness> {
        return of({ schemaVersion: 5, checkedAt: { 'xx-jobs': '2026-12-03T12:00:00Z' } });
      }
      // The dates come from their own small file: the whole report is never downloaded for them.
      override buildReport(): Observable<BuildReport> {
        throw new Error('The build report was asked for.');
      }
    }
    const fixture = await render((catalog) => new Checked(catalog));
    fixture.detectChanges();
    await fixture.whenStable();
    const [population, jobs] = [
      ...(fixture.nativeElement as HTMLElement).querySelectorAll('.card'),
    ];
    expect(facts(population)['Last changed']).toBe('1 Jan 2026');
    expect(facts(population)['Last checked']).toBeUndefined();
    expect(facts(jobs)['Last changed']).toBe('1 Jan 2026');
    expect(facts(jobs)['Last checked']).toBe('03 Dec 2026');
  });
});
