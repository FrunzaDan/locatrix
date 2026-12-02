import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideFakeData, testCatalog, testDataset } from '../../testing/fake-data-source';
import { DatasetListPage } from './dataset-list-page';

describe('DatasetListPage', () => {
  async function render() {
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
      imports: [DatasetListPage],
      providers: [provideRouter([]), ...provideFakeData(catalog)],
    }).compileComponents();
    const fixture = TestBed.createComponent(DatasetListPage);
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
});
