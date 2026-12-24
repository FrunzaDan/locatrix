import { DeferBlockBehavior, DeferBlockState, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { LocatrixDataSource } from '../../../../core/data/data-source.service';
import { ContentStore } from '../../../../core/stores/content-store.service';
import { WrittenView } from '../../../../core/stores/country-content';
import { Catalog, OverlayCollection, OverlayProperty } from '../../../../interfaces/catalog';
import { GeoEntity } from '../../../../interfaces/geography';
import { provideFakeData, testCatalog, testOverlay } from '../../../../testing/fake-data-source';
import { PlaceAirComponent } from './place-air.component';

const NORTH: GeoEntity = {
  id: 'XX1',
  countryCode: 'XX',
  name: 'North',
  level: 'nuts3',
  parentId: 'XX',
};
const VIEW: WrittenView = {
  text: (key) => (key === 'who' ? 'The agency measures it.' : ''),
  figures: [
    {
      id: 'pm25',
      refs: [],
      layers: ['xx-stations'],
      number: 10,
      label: 'Fine particles',
      text: () => 'Very small dust.',
    },
    { id: 'no2', refs: [], label: 'Nitrogen dioxide', text: () => '' },
  ],
};
const mean = (id: string, group: string, name = id): OverlayProperty => ({
  id,
  name,
  kind: 'number',
  unit: 'µg/m³',
  decimals: 1,
  group,
  bands: [
    { upTo: 10, rating: 'good', label: 'Meets the 2030 limit' },
    { upTo: 25, rating: 'fair', label: 'Meets today’s limit' },
    { rating: 'poor', label: 'Above today’s limit' },
  ],
});
function catalog(): Catalog {
  const base = testCatalog();
  return {
    ...base,
    countries: base.countries.map((c) => ({
      ...c,
      centres: { path: 'geo/XX/centres.json', level: 'nuts3', sourceIds: ['src'] },
    })),
    overlays: [
      testOverlay({
        period: '2024',
        properties: [
          mean('pm25Mean', 'PM2.5'),
          mean('pm25Mean2023', 'PM2.5 2023'),
          mean('no2Mean', 'NO2'),
        ],
      }),
    ],
  };
}
/** A station `north` degrees north of the place: 0.01 degrees are 1.1 km. */
const station = (
  id: string,
  north: number,
  properties: Record<string, string | number | null>,
) => ({
  type: 'Feature' as const,
  id,
  properties: { id, name: id, pollutants: 'PM2.5, NO2', ...properties },
  geometry: { type: 'Point' as const, coordinates: [25, 45 + north] },
});

async function render(
  features: ReturnType<typeof station>[] | null,
  centres: Record<string, readonly [number, number]> = { XX1: [25, 45] },
  view: WrittenView | undefined = VIEW,
) {
  TestBed.configureTestingModule({
    imports: [PlaceAirComponent],
    providers: [provideRouter([]), ...provideFakeData(catalog())],
    deferBlockBehavior: DeferBlockBehavior.Manual,
  });
  vi.spyOn(TestBed.inject(ContentStore), 'view').mockReturnValue(view);
  const data = TestBed.inject(LocatrixDataSource);
  const overlay = vi
    .spyOn(data, 'overlay')
    .mockReturnValue(
      features
        ? of({ type: 'FeatureCollection', features } as OverlayCollection)
        : throwError(() => new Error('gone')),
    );
  vi.spyOn(data, 'placeCentres').mockReturnValue(
    of({ schemaVersion: 5, version: 'v', countryCode: 'XX', level: 'nuts3', centres }),
  );
  const fixture = TestBed.createComponent(PlaceAirComponent);
  fixture.componentRef.setInput('place', NORTH);
  await fixture.whenStable();
  const early = overlay.mock.calls.length;
  // The stations' part, as when the card comes on screen.
  for (const block of await fixture.getDeferBlocks()) {
    await block.render(DeferBlockState.Complete);
  }
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const words = (selector: string) =>
    el.querySelector(selector)?.textContent?.replace(/\s+/g, ' ').trim() ?? null;
  return { fixture, el, words, overlay, early };
}

describe('PlaceAirComponent (ADR-0108)', () => {
  it('asks for no station before it is on screen', async () => {
    const { early, overlay } = await render([]);
    expect(early).toBe(0);
    expect(overlay).toHaveBeenCalledWith('xx-stations');
  });

  it('shows the nearest station of each pollutant, its latest mean against the limits, and a dash for a year without one', async () => {
    const { el, words } = await render([
      station('ST-1', 0.01, { uat: 'XX1', kind: 'synoptic', pm25Mean2023: 26.04, no2Mean: 9 }),
      station('ST-2', 0.03, { uat: 'XX2', pm25Mean: 12 }),
    ]);
    const pm25 = '[data-testid="air-pm25"]';
    expect(words(`${pm25} .station`)).toMatch(
      /^Station ST-1 · in this locality · 1\.1 km away · type: Synoptic$/,
    );
    expect(words(`${pm25} .latest strong`)).toBe('26.0 µg/m³');
    expect(words(`${pm25} .latest strong + span`)).toBe('yearly mean in 2023');
    expect(words(`${pm25} .latest .band`)).toContain('Above today’s limit');
    expect(words(`${pm25} table tbody tr`)).toMatch(/^26\.0 .*–$/);
    expect(words(`${pm25} table.others`)).toContain('ST-2');
    expect(words('[data-testid="air-no2"] .latest strong')).toBe('9.0 µg/m³');
    expect(words('[data-testid="air-no2"] .latest strong + span')).toBe('yearly mean in 2024');
    expect(el.querySelector('[data-testid="air-none-near"]')).toBeNull();
    expect(el.textContent).toContain('The limit of 10 km is our choice');
    expect(el.textContent).toContain('The agency measures it.');
  });

  it('links to the place of a station that is elsewhere, and names a closer one without a mean', async () => {
    const { el, words } = await render([
      station('ST-0', 0.01, {}),
      station('ST-2', 0.03, { uat: 'XX2', pm25Mean: 12, no2Mean: 9 }),
    ]);
    const link = el.querySelector('[data-testid="air-pm25"] .station a')!;
    expect(link.textContent).toContain('South');
    expect(link.getAttribute('href')).toBe('/places/XX2');
    expect(words('[data-testid="air-pm25"]')).toContain(
      'without enough valid measurements for a yearly mean in any of these years: ST-0 (1.1 km).',
    );
  });

  it('says that nobody knows when no station is near, with the nearest ones and no value', async () => {
    const { el, words } = await render([station('ST-3', 0.4, { uat: 'XX2', pm25Mean: 12.3 })]);
    expect(words('[data-testid="air-none-near"]')).toContain(
      'No official station still in use within 10 km has a yearly mean for any of these.',
    );
    expect(words('[data-testid="air-pm25"]')).toBe('Fine particles: ST-3 (South), 44.5 km');
    expect(words('[data-testid="air-no2"]')).toBe('Nitrogen dioxide: –');
    expect(el.textContent).not.toContain('12.3');
    expect(el.querySelector('table')).toBeNull();
  });

  it('names a near station without a mean also when no station with one is near', async () => {
    const { words } = await render([
      station('ST-0', 0.01, { pollutants: 'PM2.5' }),
      station('ST-3', 0.4, { uat: 'XX2', pm25Mean: 12.3 }),
    ]);
    expect(words('[data-testid="air-pm25"]')).toContain('ST-3 (South), 44.5 km');
    expect(words('[data-testid="air-pm25"]')).toContain('ST-0 (1.1 km)');
    expect(words('[data-testid="air-no2"]')).not.toContain('ST-0');
  });

  it('rates a mean as it is written: 10.04 is 10.0 and meets the limit of 10', async () => {
    const { words } = await render([station('ST-1', 0.01, { uat: 'XX1', pm25Mean: 10.04 })]);
    expect(words('[data-testid="air-pm25"] .latest strong')).toBe('10.0 µg/m³');
    expect(words('[data-testid="air-pm25"] .latest .band')).toContain('Meets the 2030 limit');
  });

  it('keeps the value of one pollutant and says the other has no station near', async () => {
    const { words } = await render([
      station('ST-1', 0.01, { uat: 'XX1', pm25Mean: 12, pollutants: 'PM2.5' }),
      station('ST-3', 0.4, { uat: 'XX2', no2Mean: 31 }),
    ]);
    expect(words('[data-testid="air-pm25"] .latest')).toContain('12.0');
    expect(words('[data-testid="air-no2"] .far')).toContain(
      'The nearest one with a yearly mean is ST-3, in South, 44.5 km away.',
    );
    expect(words('[data-testid="air-no2"]')).not.toContain('31');
  });

  it('says so when the place has no published position', async () => {
    const { el } = await render([station('ST-1', 0.01, { pm25Mean: 12 })], {});
    expect(el.textContent).toContain('The position of this locality is not published');
  });

  it('offers to try again when the stations cannot be loaded', async () => {
    const { el, fixture, overlay } = await render(null);
    expect(el.textContent).toContain('The stations could not be loaded.');
    overlay.mockReturnValue(
      of({
        type: 'FeatureCollection',
        features: [station('ST-1', 0.01, { uat: 'XX1', pm25Mean: 12 })],
      } as OverlayCollection),
    );
    el.querySelector<HTMLButtonElement>('lx-view-state button')!.click();
    await fixture.whenStable();
    expect(el.textContent).toContain('ST-1');
  });

  it('shows no card in a country whose content does not fill the view', async () => {
    const { el } = await render([], {}, { text: () => '', figures: [] });
    expect(el.querySelector('[data-testid="place-air"]')).toBeNull();
  });
});
