import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { LocatrixDataSource } from '../../../core/data/data-source.service';
import { COUNT_LAYERS_VIEW } from '../../../shared/map/count-layers';
import {
  FakeDataSource,
  provideFakeData,
  TEST_CONTENT,
  testCatalog,
  testDataset,
  testOverlay,
} from '../../../testing/fake-data-source';
import { CountedInComponent } from './counted-in.component';

async function render(properties: Record<string, string>): Promise<HTMLElement> {
  const source = new FakeDataSource(testCatalog([testDataset()]));
  source.contentValue = {
    ...TEST_CONTENT,
    views: [
      {
        id: COUNT_LAYERS_VIEW,
        figures: [
          {
            id: 'people',
            refs: [{ datasetId: 'xx-population', indicatorId: 'population' }],
            layers: ['xx-stations'],
          },
        ],
      },
    ],
  };
  TestBed.configureTestingModule({
    imports: [CountedInComponent],
    providers: [
      ...provideFakeData(testCatalog([testDataset()])),
      { provide: LocatrixDataSource, useValue: source },
      provideRouter([]),
    ],
  });
  const fixture = TestBed.createComponent(CountedInComponent);
  fixture.componentRef.setInput('overlay', testOverlay());
  fixture.componentRef.setInput('feature', { properties: { id: '1', name: 'One', ...properties } });
  await fixture.whenStable();
  await fixture.whenStable();
  return fixture.nativeElement as HTMLElement;
}

describe('CountedInComponent (ADR-0120)', () => {
  it('leads a point to the row of its count on the page of its place', async () => {
    const link = (await render({ uat: 'XX1' })).querySelector('[data-testid="counted-in"]');
    expect(link?.textContent?.trim()).toBe('Population, North');
    expect(link?.getAttribute('href')).toBe('/places/XX1#value-xx-population/population');
  });

  it('says nothing for a point without a place, or of a place that is not known', async () => {
    expect((await render({})).querySelector('p')).toBeNull();
    TestBed.resetTestingModule();
    expect((await render({ uat: 'ZZ9' })).querySelector('p')).toBeNull();
  });
});
