import { WrittenView } from '../../../../core/stores/country-content';
import { OverlayCollection, OverlayInfo, OverlayProperty } from '../../../../interfaces/catalog';
import { testOverlay } from '../../../../testing/fake-data-source';
import { airNear, airSettings, latestMean, yearMeans } from './nearest-air';

const mean = (id: string, group: string): OverlayProperty => ({
  id,
  name: id,
  kind: 'number',
  unit: 'µg/m³',
  decimals: 1,
  group,
});
/** The layer's own year is 2024; fine particles also have 2023 and 2022. */
const LAYER: OverlayInfo = testOverlay({
  period: '2024',
  properties: [
    { id: 'kind', name: 'Station type', kind: 'text' },
    mean('pm25Mean', 'PM2.5'),
    mean('pm25Capture', 'PM2.5'),
    mean('pm25Mean2023', 'PM2.5 2023'),
    mean('pm25Mean2022', 'PM2.5 2022'),
    mean('no2Mean', 'NO2'),
  ],
});
const VIEW: WrittenView = {
  text: () => '',
  figures: [
    {
      id: 'pm25',
      refs: [],
      layers: ['xx-stations'],
      number: 10,
      label: 'Fine',
      text: () => 'Dust',
    },
    { id: 'no2', refs: [], label: null, text: () => '' },
  ],
};
/** A station `north` degrees north of the place: 0.01 degrees are 1.1 km. */
const station = (
  id: string,
  north: number,
  properties: Record<string, string | number | null>,
) => ({
  type: 'Feature' as const,
  id,
  properties: { id, name: id.toUpperCase(), pollutants: 'PM2.5, NO2', ...properties },
  geometry: { type: 'Point' as const, coordinates: [25, 45 + north] },
});
const near = (...features: ReturnType<typeof station>[]) =>
  airNear(
    airSettings(VIEW)!,
    LAYER,
    { type: 'FeatureCollection', features } as OverlayCollection,
    [25, 45],
  );

describe('the air at the nearest station (ADR-0108)', () => {
  it('reads the layer, the distance and the pollutants from the view, or nothing when one is missing', () => {
    expect(airSettings(VIEW)).toEqual({
      layerId: 'xx-stations',
      maxKm: 10,
      pollutants: [
        { id: 'pm25', label: 'Fine', what: 'Dust' },
        { id: 'no2', label: 'no2', what: '' },
      ],
    });
    expect(airSettings(undefined)).toBeNull();
    const [first] = VIEW.figures;
    expect(airSettings({ ...VIEW, figures: [{ ...first, layers: [] }] })).toBeNull();
    expect(airSettings({ ...VIEW, figures: [{ ...first, number: undefined }] })).toBeNull();
  });

  it('finds the years of a pollutant, oldest first; the property without a year is the layer’s own', () => {
    expect(yearMeans(LAYER, 'pm25').map((m) => [m.year, m.property.id])).toEqual([
      [2022, 'pm25Mean2022'],
      [2023, 'pm25Mean2023'],
      [2024, 'pm25Mean'],
    ]);
    expect(yearMeans(LAYER, 'no2').map((m) => m.year)).toEqual([2024]);
    expect(yearMeans(LAYER, 'o3')).toEqual([]);
    // A layer whose period is not one year gives its own property no year.
    expect(yearMeans({ ...LAYER, period: '2021–2024' }, 'no2')).toEqual([]);
  });

  it('takes the nearest station with a mean of that pollutant, not simply the nearest station', () => {
    const [pm25, no2] = near(
      station('far', 0.05, { pm25Mean: 12, no2Mean: 30, uat: 'XX2', kind: 'synoptic' }),
      station('close', 0.01, { no2Mean: 20 }),
    );
    expect(pm25.nearest).toMatchObject({
      id: 'far',
      name: 'FAR',
      placeId: 'XX2',
      type: 'synoptic',
      means: [12],
    });
    expect(pm25.nearest!.km).toBeCloseTo(5.56, 1);
    // The closer one lists the pollutant and has no mean: named, never shown as a value.
    expect(pm25.withoutMean.map((s) => s.id)).toEqual(['close']);
    expect(no2.nearest!.id).toBe('close');
    expect(no2.nearest!.placeId).toBeNull();
    expect(no2.others.map((s) => s.id)).toEqual(['far']);
    expect(no2.withoutMean).toEqual([]);
  });

  it('leaves out of the other stations those past the distance, and keeps the nearest however far', () => {
    const [pm25] = near(
      station('a', 0.5, { pm25Mean: 9 }),
      station('b', 0.2, { pm25Mean2022: 8 }),
      station('silent', 0.15, {}),
    );
    expect(pm25.nearest!.id).toBe('b');
    expect(pm25.nearest!.km).toBeGreaterThan(10);
    expect(pm25.others).toEqual([]);
    // 17 km away: too far to be named as closer.
    expect(pm25.withoutMean).toEqual([]);
  });

  it('counts a station the page writes as 10.0 km as within 10 km', () => {
    // 10.03 km and 10.08 km north.
    const [inside] = near(station('a', 0.0902, { pm25Mean: 9 }));
    expect(inside.nearest!.km).toBeGreaterThan(10);
    expect(inside.near).toBe(true);
    const [outside] = near(station('a', 0.0906, { pm25Mean: 9 }));
    expect(outside.near).toBe(false);
  });

  it('has no column for a year that no station has a value of: it is not published yet', () => {
    const [pm25, no2] = near(station('a', 0.01, { pm25Mean2022: 14, pm25Mean2023: 9 }));
    expect(pm25.years.map((y) => y.year)).toEqual([2022, 2023]);
    expect(no2.years).toEqual([]);
  });

  it('does not say a station lacks a mean of what it does not measure', () => {
    const [pm25] = near(station('no2-only', 0.01, { pollutants: 'NO2', no2Mean: 5 }));
    expect(pm25.nearest).toBeNull();
    expect(pm25.withoutMean).toEqual([]);
  });

  it('shows the latest year that has a mean, and a mean of 0 is a value', () => {
    const [pm25] = near(station('a', 0.01, { pm25Mean2022: 14, pm25Mean2023: 0 }));
    expect(latestMean(pm25, pm25.nearest!)).toMatchObject({ year: 2023, value: 0 });
    expect(latestMean(pm25, { ...pm25.nearest!, means: [null, null] })).toBeNull();
  });
});
