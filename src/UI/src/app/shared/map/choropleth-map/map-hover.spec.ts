import type { Map as MapLibreMap } from 'maplibre-gl';
import { PointedPlace } from '../../pointed-place/pointed-place.service';
import { MapHoverLink } from './map-hover';
import type { PlaceLayers } from './place-layers';

/** A map that records its handlers, so the test can move the pointer. */
function fakeMap() {
  const handlers = new Map<string, (e: unknown) => void>();
  const map = {
    on: (type: string, handler: (e: unknown) => void) => handlers.set(type, handler),
  } as unknown as MapLibreMap;
  return { map, fire: (type: string, e: unknown = {}) => handlers.get(type)?.(e) };
}

describe('MapHoverLink (ADR-0123)', () => {
  function setup() {
    const outlined: (string | null)[] = [];
    const places = { setHovered: (_m: unknown, id: string | null) => outlined.push(id) };
    const pointed = new PointedPlace();
    const link = new MapHoverLink(places as unknown as PlaceLayers, pointed);
    const { map, fire } = fakeMap();
    const at: Record<number, string> = { 1: 'a', 2: 'b' };
    link.register(map, (p) => at[p.x]);
    return {
      outlined,
      pointed,
      link,
      map,
      move: (x: number) => fire('mousemove', { point: { x } }),
      fire,
    };
  }

  it('tells the page the place under the pointer, and none when it leaves', () => {
    const { pointed, move, fire, link } = setup();
    const row = {};
    move(1);
    expect(pointed.id()).toBe('a');
    move(2);
    expect(pointed.elsewhere(row)).toBe('b');
    fire('mouseout');
    expect(pointed.id()).toBeNull();
    move(1);
    link.end();
    expect(pointed.id()).toBeNull();
  });

  it('outlines the place of another view only while the pointer is on no place, and again when it leaves', () => {
    const { outlined, pointed, link, map, move, fire } = setup();
    const row = {};
    pointed.point(row, 'row');
    link.follow(map);
    move(1);
    pointed.point(row, 'other');
    link.follow(map);
    link.follow(null);
    expect(outlined).toEqual(['row']);
    fire('mouseout');
    expect(outlined).toEqual(['row', 'other']);
  });

  it('works alone on a page that shares nothing', () => {
    const outlined: (string | null)[] = [];
    const places = { setHovered: (_m: unknown, id: string | null) => outlined.push(id) };
    const link = new MapHoverLink(places as unknown as PlaceLayers, null);
    const { map, fire } = fakeMap();
    link.register(map, () => 'a');
    fire('mousemove', { point: { x: 1 } });
    fire('mouseout');
    expect(outlined).toEqual([null]);
  });
});
