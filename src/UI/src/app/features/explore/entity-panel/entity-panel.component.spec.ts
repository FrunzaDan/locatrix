import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideFakeData, testCatalog, testDataset } from '../../../testing/fake-data-source';
import { EntityDetail, EntityPanelComponent } from './entity-panel.component';

/** Museums whose records are published (ADR-0083). */
const museums = testDataset({
  id: 'xx-museums',
  indicators: [{ ...testDataset().indicators[0], id: 'museums', name: 'Museums', unit: 'count' }],
  items: {
    path: 'datasets/xx-museums/items/',
    indicators: ['museums'],
    count: 3,
    parts: { museums: ['XX'] },
  },
});
const detail: EntityDetail = {
  id: 'XX1',
  name: 'North',
  levelLabel: 'Region',
  value: 3,
  rank: 1,
  of: 2,
  series: [],
};

async function render(d: EntityDetail, datasetId = museums.id) {
  TestBed.configureTestingModule({
    providers: [...provideFakeData(testCatalog([museums, testDataset()])), provideRouter([])],
  });
  const fixture = TestBed.createComponent(EntityPanelComponent);
  fixture.componentRef.setInput('detail', d);
  fixture.componentRef.setInput('indicatorName', 'Museums');
  fixture.componentRef.setInput('period', '2024');
  fixture.componentRef.setInput('indicator', {
    datasetId,
    indicatorId: datasetId === museums.id ? 'museums' : 'population',
  });
  await fixture.whenStable();
  return fixture.nativeElement as HTMLElement;
}

describe('EntityPanelComponent value details (ADR-0084)', () => {
  it('offers the details of the place’s value beside it', async () => {
    const el = await render(detail);
    const button = el.querySelector('.value [data-testid="value-details"]');
    expect(button?.getAttribute('aria-label')).toBe('Details of 3 count: Museums, North, 2024');
    expect(button?.getAttribute('aria-haspopup')).toBe('dialog');
  });

  it('offers details of 0 and of a dataset that publishes only numbers, never of a missing value', async () => {
    expect(
      (await render({ ...detail, value: 0 })).querySelector('[data-testid="value-details"]'),
    ).not.toBeNull();
    TestBed.resetTestingModule();
    expect(
      (await render(detail, 'xx-population')).querySelector('[data-testid="value-details"]'),
    ).not.toBeNull();
    TestBed.resetTestingModule();
    expect(
      (await render({ ...detail, value: undefined })).querySelector(
        '[data-testid="value-details"]',
      ),
    ).toBeNull();
  });
});
