import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ContentStore } from '../../../../core/stores/content-store.service';
import { WrittenView } from '../../../../core/stores/country-content';
import { GeoEntity } from '../../../../interfaces/geography';
import { PlaceArtifact } from '../../../../interfaces/place';
import { provideFakeData } from '../../../../testing/fake-data-source';
import { placeCatalog } from '../../../../testing/place-fixture';
import { Catalog, OverlayInfo } from '../../../../interfaces/catalog';
import { PlaceHereComponent } from './place-here.component';

const NORTH: GeoEntity = {
  id: 'XX1',
  countryCode: 'XX',
  name: 'North',
  level: 'nuts3',
  parentId: 'XX',
};
const VIEW: WrittenView = {
  text: (key) => (key === 'note' ? 'Not what people can reach.' : ''),
  figures: [
    {
      id: 'doctors',
      refs: [{ datasetId: 'xx-doctors', indicatorId: 'doctors' }],
      label: 'Doctors',
      text: (key) =>
        ({ by: 'Office', zero: 'Office counts 0.', none: 'Not in the table.' })[key] ?? '',
    },
  ],
};
const file = (values?: number[]) =>
  ({
    datasets: values
      ? [
          {
            id: 'xx-doctors',
            version: '1',
            periods: ['2024'],
            indicators: [{ id: 'doctors', values }],
          },
        ]
      : [],
  }) as unknown as PlaceArtifact;

async function render(
  place: GeoEntity,
  own: PlaceArtifact | null,
  view?: WrittenView,
  catalog: Catalog = placeCatalog(),
) {
  TestBed.configureTestingModule({
    imports: [PlaceHereComponent],
    providers: [provideRouter([]), ...provideFakeData(catalog)],
  });
  vi.spyOn(TestBed.inject(ContentStore), 'view').mockReturnValue(view);
  const fixture = TestBed.createComponent(PlaceHereComponent);
  fixture.componentRef.setInput('place', place);
  fixture.componentRef.setInput('file', own);
  // The catalog arrives after the first pass.
  for (let i = 0; i < 3; i++) {
    await fixture.whenStable();
    fixture.detectChanges();
  }
  return fixture.nativeElement as HTMLElement;
}

describe('PlaceHereComponent', () => {
  it('lists a value with who counts it, its year, a link to its tab and the source', async () => {
    const el = await render(NORTH, file([4]), VIEW);
    const row = el.querySelector('[data-item="doctors"]')!;
    expect(row.querySelector('.value')!.textContent).toBe('4');
    expect(row.querySelector('.meta')!.textContent).toMatch(/^Office · \d{4}$/);
    expect(row.querySelector('a')!.getAttribute('href')).toContain(
      'tab=health#place-ds-xx-doctors',
    );
    expect(el.textContent).toContain('Not what people can reach.');
    expect(el.textContent).not.toContain('Not listed');
    expect(el.querySelector('lx-source-chip a')).not.toBeNull();
  });

  it('links to the map with the layers the catalog has, only where something is counted', async () => {
    const view = {
      ...VIEW,
      figures: [{ ...VIEW.figures[0], layers: ['xx-doctors-map', 'xx-not-published'] }],
    };
    const catalog = {
      ...placeCatalog(),
      overlays: [{ id: 'xx-doctors-map', countryCode: 'XX' } as OverlayInfo],
    };
    const link = '[data-testid="place-here-map-doctors"]';
    const el = await render(NORTH, file([4]), view, catalog);
    const map = el.querySelector(link)!;
    expect(map.getAttribute('href')).toBe('/gods-eye?overlays=xx-doctors-map&place=XX1');
    expect(map.getAttribute('aria-label')).toBe('Show on the map: Doctors');
    TestBed.resetTestingModule();
    expect((await render(NORTH, file([0]), view, catalog)).querySelector(link)).toBeNull();
    TestBed.resetTestingModule();
    expect((await render(NORTH, file([4]), view)).querySelector(link)).toBeNull();
  });

  it('explains a missing value and links to the dataset instead', async () => {
    const el = await render(NORTH, file(), VIEW);
    expect(el.querySelector('.is-none .value')!.textContent).toBe('not listed');
    expect(el.textContent).toContain('“Not listed” means');
    expect(el.querySelector('li a')!.getAttribute('href')).toBe(
      '/datasets/xx-doctors#indicator-doctors',
    );
  });

  it('is only on places of the finest level, and only where the country fills the view', async () => {
    const country = { ...NORTH, id: 'XX', level: 'country' as const };
    expect((await render(country, file([4]), VIEW)).querySelector('section')).toBeNull();
    TestBed.resetTestingModule();
    expect((await render(NORTH, file([4]))).querySelector('section')).toBeNull();
    TestBed.resetTestingModule();
    expect((await render(NORTH, null, VIEW)).querySelector('section')).toBeNull();
  });
});
