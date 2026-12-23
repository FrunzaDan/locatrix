import { TestBed } from '@angular/core/testing';
import { ContentFigure } from '../../../interfaces/content';
import { WrittenView } from '../../../core/stores/country-content';
import { DatasetInfo, OverlayInfo } from '../../../interfaces/catalog';
import { PlaceArtifact } from '../../../interfaces/place';
import { ContentStore } from '../../../core/stores/content-store.service';
import { CatalogStore } from '../../../core/stores/catalog-store.service';
import { provideFakeData } from '../../../testing/fake-data-source';
import { hasPlaceView, tabOfView } from './place-views';
import { PlaceViewsService } from './place-views.service';

const view = (figure: Partial<ContentFigure> = {}): WrittenView => ({
  text: () => '',
  figures: [
    {
      id: 'stations',
      refs: [{ datasetId: 'xx-rail', indicatorId: 'stations' }],
      ...figure,
      label: null,
      text: () => '',
    },
  ],
});
const file = (values: (number | null)[]) =>
  ({
    datasets: [{ id: 'xx-rail', indicators: [{ id: 'stations', values }] }],
  }) as unknown as PlaceArtifact;

describe('the written views of a place (ADR-0104)', () => {
  it('has a view when its first figure has a value here', () => {
    expect(hasPlaceView(view(), file([null, 0]))).toBe(true);
    expect(hasPlaceView(view(), file([null, null]))).toBe(false);
    expect(hasPlaceView(undefined, file([1]))).toBe(false);
    expect(hasPlaceView(view(), null)).toBe(false);
  });

  it('asks for at least the number the figure names, in the latest value', () => {
    expect(hasPlaceView(view({ number: 1 }), file([2, 0]))).toBe(false);
    expect(hasPlaceView(view({ number: 1 }), file([0, 1, null]))).toBe(true);
  });

  it('sits on the top-level tab of its first figure', () => {
    const datasets = [{ id: 'xx-rail', category: 'rail' }] as DatasetInfo[];
    const categories = [
      { id: 'transport', name: 'Transport' },
      { id: 'rail', name: 'Rail', parent: 'transport' },
    ];
    expect(tabOfView(view(), datasets, categories)).toBe('transport');
    expect(tabOfView(view(), [], categories)).toBeNull();
  });

  it('takes a view that starts from a map layer on the tab of that layer, value or not', () => {
    const air = view({ refs: [], layers: ['xx-stations'], number: 10 });
    const overlays = [{ id: 'xx-stations', category: 'air' }] as OverlayInfo[];
    const categories = [
      { id: 'environment', name: 'Environment' },
      { id: 'air', name: 'Air', parent: 'environment' },
    ];
    expect(hasPlaceView(air, file([]))).toBe(true);
    expect(hasPlaceView(air, null)).toBe(false);
    expect(hasPlaceView(view({ refs: [] }), file([1]))).toBe(false);
    // Without the distance the card would be empty.
    expect(hasPlaceView(view({ refs: [], layers: ['xx-stations'] }), file([1]))).toBe(false);
    expect(tabOfView(air, [], categories, overlays)).toBe('environment');
    expect(tabOfView(air, [], categories)).toBeNull();
  });

  it('gives a view about one locality only to the finest level', async () => {
    TestBed.configureTestingModule({ providers: provideFakeData() });
    const catalog = TestBed.inject(CatalogStore);
    await vi.waitFor(() => expect(catalog.datasets().length).toBeGreaterThan(0));
    vi.spyOn(TestBed.inject(ContentStore), 'view').mockReturnValue(
      view({ refs: [{ datasetId: 'xx-population', indicatorId: 'population' }] }),
    );
    const views = TestBed.inject(PlaceViewsService);
    const ids = (level: PlaceArtifact['level']) =>
      views
        .of({
          level,
          datasets: [{ id: 'xx-population', indicators: [{ id: 'population', values: [1] }] }],
        } as unknown as PlaceArtifact)
        .map((v) => v.id);
    expect(ids('nuts3')).toContain('train-to-work');
    expect(ids('country')).toContain('budget');
    expect(ids('country')).not.toContain('train-to-work');
  });
});
