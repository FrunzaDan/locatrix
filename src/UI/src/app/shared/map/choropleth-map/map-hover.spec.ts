import type { Map as MapLibreMap } from 'maplibre-gl';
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

describe('MapHoverLink (hover wave, idea 3)', () => {
  it('tells the page the place under the pointer once per change, and null when it leaves', () => {
    const hovered: string[] = [];
    const told: (string | null)[] = [];
    const places = { setHovered: (_m: unknown, id: string | null) => hovered.push(String(id)) };
    const link = new MapHoverLink(places as unknown as PlaceLayers, (id) => told.push(id));
    const { map, fire } = fakeMap();
    const at: Record<number, string> = { 1: 'a', 2: 'b' };
    link.register(
      map,
      (p) => at[p.x],
      () => 'row',
    );
    fire('mousemove', { point: { x: 1, y: 0 } });
    fire('mousemove', { point: { x: 1, y: 0 } });
    fire('mousemove', { point: { x: 2, y: 0 } });
    fire('mouseout');
    expect(told).toEqual(['a', 'b', null]);
    // Leaving the map outlines what the page points at again.
    expect(hovered).toEqual(['row']);
  });

  it('outlines a row’s place only while the pointer is not on a place', () => {
    const hovered: (string | null)[] = [];
    const places = { setHovered: (_m: unknown, id: string | null) => hovered.push(id) };
    const link = new MapHoverLink(places as unknown as PlaceLayers, () => undefined);
    const { map, fire } = fakeMap();
    link.register(
      map,
      () => 'a',
      () => null,
    );
    link.follow(map, 'row');
    fire('mousemove', { point: { x: 0, y: 0 } });
    link.follow(map, 'other');
    link.follow(null, 'none');
    expect(hovered).toEqual(['row']);
  });
});
