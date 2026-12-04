import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Observable, of } from 'rxjs';
import { BuildReport } from '../../interfaces/build-report';
import { LocatrixDataSource } from '../../services/data-source.service';
import {
  FakeDataSource,
  provideFakeData,
  testCatalog,
  testDataset,
} from '../../testing/fake-data-source';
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

  const facts = (card: Element) =>
    Object.fromEntries(
      [...card.querySelectorAll('dl > div')].map((d) => [
        d.querySelector('dt')?.textContent?.trim(),
        d.querySelector('dd')?.textContent?.trim(),
      ]),
    );

  it('says when each dataset last changed, and when it was last checked only if it was', async () => {
    class Checked extends FakeDataSource {
      override buildReport(): Observable<BuildReport> {
        return of({
          generatedAt: '2026-12-04T10:00:00Z',
          steps: [
            {
              id: 'xx-jobs',
              kind: 'dataset',
              status: 'published',
              startedAt: '2026-12-04T10:00:00Z',
              durationMs: 1,
              rowsRead: 1,
              rowsPublished: 1,
              issues: [],
              freshness: {
                checkedAt: '2026-12-03T12:00:00Z',
                changed: 'no',
                ran: false,
                reason: 'No source changed.',
                sources: [],
              },
            },
          ],
        });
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
