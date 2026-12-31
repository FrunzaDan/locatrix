import { TestBed } from '@angular/core/testing';
import { Map as MapLibreMap, Popup } from 'maplibre-gl';
import { quantileScale } from '../../colour/color-scale';
import { ChoroplethMapComponent } from './choropleth-map.component';
import { MapPosition } from './map-types';
import { registerPointer } from './map-pointer';
import { MapSpots } from './map-spots';
import { PlaceLayers } from './place-layers';

// Drawing on the map (wave C, God's Eye's area and measure tools): clicks become `mapClicked`, nothing is selected.

describe('map drawing mode', () => {
  /** A MapLibre map stand-in: the pointer's handlers, a canvas style. */
  function fakeMap() {
    const handlers = new Map<string, (e: unknown) => void>();
    const canvas = { style: { cursor: '' } };
    const map = {
      on: (event: string, handler: (e: unknown) => void) => handlers.set(event, handler),
      getCanvas: () => canvas,
    } as unknown as MapLibreMap;
    return { map, handlers, canvas };
  }

  it('hands a click to the drawing while it is on, and selects as before when it is off', () => {
    const { map, handlers, canvas } = fakeMap();
    const spots = {
      at: () => null,
      leave: () => undefined,
      cardFeatureAt: () => null,
      placeAt: () => 'XX1',
    } as unknown as MapSpots;
    const places = { setHovered: () => undefined } as unknown as PlaceLayers;
    const popup = { remove: () => popup } as unknown as Popup;
    const picked: string[] = [];
    const clicked: MapPosition[] = [];
    let drawing = true;
    registerPointer(
      map,
      popup,
      spots,
      places,
      {
        feature: () => picked.push('feature'),
        group: () => picked.push('group'),
        place: (id) => picked.push(id),
      },
      { drawing: { active: () => drawing, clicked: (p) => clicked.push(p) } },
    );
    const click = { point: { x: 1, y: 2 }, lngLat: { lng: 25.1234567, lat: 45.7654321 } };
    handlers.get('mousemove')!(click);
    expect(canvas.style.cursor).toBe('crosshair');
    handlers.get('click')!(click);
    expect(clicked).toEqual([[25.12346, 45.76543]]);
    expect(picked).toEqual([]);

    drawing = false;
    handlers.get('mousemove')!(click);
    expect(canvas.style.cursor).toBe('');
    handlers.get('click')!(click);
    expect(picked).toEqual(['XX1']);
    expect(clicked.length).toBe(1);
  });

  it('selects nothing from the map or with Enter while drawing', async () => {
    const fixture = TestBed.createComponent(ChoroplethMapComponent);
    const ref = fixture.componentRef;
    ref.setInput('scale', quantileScale([1, 2]));
    ref.setInput('drawing', true);
    await fixture.whenStable();
    const map = fixture.componentInstance;
    const selected: string[] = [];
    map.entitySelected.subscribe((id) => selected.push(id));
    map.featureSelected.subscribe((f) => selected.push(f.featureId));
    map['selected'].place('XX1');
    map['selected'].feature({ layerId: 'l', featureId: 'f', properties: {} });
    const enter = { key: 'Enter', altKey: false, ctrlKey: false, metaKey: false };
    // Used (nothing else happens on the page) but selects nothing.
    expect(map['keyboard'].handleKey(enter)).toBe(true);
    expect(selected).toEqual([]);

    ref.setInput('drawing', false);
    await fixture.whenStable();
    map['selected'].place('XX1');
    expect(selected).toEqual(['XX1']);
  });
});
