import { SceneInfo } from '../../interfaces/catalog';
import { FALLBACK_CATEGORY_ICON } from '../indicators/data-icons';
import { categoryScale, quantileScale } from '../colour/color-scale';
import {
  geometryIcon,
  legendEntryOf,
  periodPosition,
  pulseDiameter,
  sceneIcons,
} from './map-motion';
import { POINT_RADIUS } from './overlay-format';

describe('geometryIcon', () => {
  it('pictures points, lines and areas differently', () => {
    expect(geometryIcon('point')).toBe('location_on');
    expect(geometryIcon('line')).toBe('polyline');
    expect(geometryIcon('polygon')).toBe('pentagon');
  });
});

describe('periodPosition', () => {
  const periods = ['2024', '2023', '2022', '2021', '2020'];

  it('puts the oldest period at 0 and the latest at 1', () => {
    expect(periodPosition(periods, '2020')).toBe(0);
    expect(periodPosition(periods, '2024')).toBe(1);
    expect(periodPosition(periods, '2022')).toBe(0.5);
  });

  it('draws no marker for an unknown period or fewer than two periods', () => {
    expect(periodPosition(periods, '1999')).toBeNull();
    expect(periodPosition(periods, undefined)).toBeNull();
    expect(periodPosition(['2024'], '2024')).toBeNull();
  });
});

describe('pulseDiameter', () => {
  const domain = [2.5, 7] as const;

  it('starts a ring at the drawn point, bigger for a bigger magnitude', () => {
    expect(pulseDiameter(2.5, domain)).toBe(2 * POINT_RADIUS[0]);
    expect(pulseDiameter(7, domain)).toBe(2 * POINT_RADIUS[1]);
    expect(pulseDiameter(5, domain)).toBeGreaterThan(pulseDiameter(3, domain));
  });

  it('clamps to the domain and treats a missing magnitude as the smallest', () => {
    expect(pulseDiameter(9.5, domain)).toBe(2 * POINT_RADIUS[1]);
    expect(pulseDiameter(null, domain)).toBe(2 * POINT_RADIUS[0]);
    expect(pulseDiameter(Number.NaN, domain)).toBe(2 * POINT_RADIUS[0]);
  });
});

describe('sceneIcons', () => {
  const scene = (fill: string, compare?: string): SceneInfo => ({
    id: 's',
    countryCode: 'XX',
    title: 'T',
    question: 'Q',
    lookFor: 'L',
    caveats: [],
    view: {
      level: 'coarse',
      fill: { datasetId: fill, indicatorId: 'a' },
      ...(compare ? { compare: { datasetId: compare, indicatorId: 'b' } } : {}),
    },
  });
  const categories = new Map([
    ['set-a', 'demographics'],
    ['set-b', 'demographics'],
    ['set-c', 'health'],
  ]);

  it("shows an indicator's own icon when its id names a thing", () => {
    const cars = scene('vehicles');
    const view = { ...cars.view, fill: { datasetId: 'vehicles', indicatorId: 'passenger_cars' } };
    expect(sceneIcons({ ...cars, view }, new Map([['vehicles', 'transport']]))).toEqual([
      'directions_car',
    ]);
  });

  it('falls back to the category, and shows the compared one when it is another kind', () => {
    expect(sceneIcons(scene('set-a'), categories)).toEqual(['groups']);
    expect(sceneIcons(scene('set-a', 'set-c'), categories)).toEqual(['groups', 'medical_services']);
    expect(sceneIcons(scene('set-a', 'set-b'), categories)).toEqual(['groups']);
  });

  it('falls back for a dataset the catalog does not list', () => {
    expect(sceneIcons(scene('unknown'), categories)).toEqual([FALLBACK_CATEGORY_ICON]);
  });
});

describe('legendEntryOf', () => {
  const scale = quantileScale([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);

  it('finds the class whose colour the map draws for the value', () => {
    const last = scale.classes.length - 1;
    expect(legendEntryOf(scale, 1, false)).toBe('c0');
    expect(legendEntryOf(scale, 10, false)).toBe(`c${last}`);
  });

  it('tells categories apart that share a colour, and one the catalog does not list', () => {
    const categories = Array.from({ length: 11 }, (_, i) => ({ code: i + 1, label: `P${i + 1}` }));
    const parties = categoryScale(categories);
    expect([9, 10, 11].map((code) => legendEntryOf(parties, code, false))).toEqual([
      'c8',
      'c9',
      'c10',
    ]);
    expect(legendEntryOf(parties, 99, false)).toBe('noData');
  });

  it('names no data and coverage gaps', () => {
    expect(legendEntryOf(scale, undefined, false)).toBe('noData');
    expect(legendEntryOf(scale, Number.NaN, false)).toBe('noData');
    expect(legendEntryOf(scale, 5, true)).toBe('gap');
  });
});
