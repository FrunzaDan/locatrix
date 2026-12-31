import { Map as MapLibreMap, Popup } from 'maplibre-gl';
import { mapPopup, registerPointer } from './map-pointer';
import { MapSpots } from './map-spots';
import { MapFeatureRef } from './map-types';
import { PlaceLayers } from './place-layers';

/** A map as far as a popup knows it when it opens: only its container. */
const mapIn = (container: HTMLElement) => ({ getContainer: () => container }) as MapLibreMap;

describe('the map’s hover card (mapPopup)', () => {
  /** Opens the popup as MapLibre does: the element is in its own map's container, then `open` fires. */
  function open(popup: ReturnType<typeof mapPopup>, own: HTMLElement): HTMLElement {
    const card = document.createElement('div');
    own.append(card);
    vi.spyOn(popup, 'getElement').mockReturnValue(card);
    popup.fire('open');
    return card;
  }

  it('stays in its own map without a partner', () => {
    const own = document.createElement('div');
    expect(open(mapPopup(), own).parentElement).toBe(own);
    expect(
      open(
        mapPopup(() => null),
        own,
      ).parentElement,
    ).toBe(own);
  });

  it('shows in the partner’s map, which no divider clips', () => {
    const own = document.createElement('div');
    const partner = document.createElement('div');
    expect(
      open(
        mapPopup(() => mapIn(partner)),
        own,
      ).parentElement,
    ).toBe(partner);
  });
});

describe('what the pointer tells the page and opens', () => {
  function setup() {
    const handlers = new Map<string, (e?: unknown) => void>();
    const map = {
      on: (event: string, handler: (e: unknown) => void) => handlers.set(event, handler),
      getCanvas: () => ({ style: {} }),
      project: (at: { lng: number; lat: number }) => at,
    } as unknown as MapLibreMap;
    let isOpen = false;
    let keyboard = false;
    let refreshing: string | null = null;
    let feature: MapFeatureRef | null = null;
    let group = false;
    let covered = false;
    /** What the spots were asked, in order. */
    const asked: string[] = [];
    const spots = {
      at: (_: unknown, point: { lng?: number; lat?: number }, chosen?: boolean) => {
        asked.push(chosen ? 'chosen' : 'pointed');
        refreshing = point.lng === undefined ? null : `${point.lng},${point.lat}`;
        return { element: document.createElement('div'), text: '', key: '', feature };
      },
      cardFeatureAt: () => ({
        layer: { id: 'l' },
        properties: { id: 'a' },
        ...(group ? { group: { id: 1, count: 2, position: [25, 45] } } : {}),
      }),
      placeAt: () => undefined,
      leave: () => asked.push('left'),
    } as unknown as MapSpots;
    const log: string[] = [];
    const popup = {
      setLngLat: () => popup,
      setDOMContent: () => {
        if (refreshing) {
          log.push(`content at ${refreshing}`);
        }
        return popup;
      },
      addTo: () => {
        isOpen = true;
        log.push('tooltip');
      },
      remove: () => {
        isOpen = false;
        log.push('no tooltip');
      },
      isOpen: () => isOpen,
    } as unknown as Popup;
    const told: (string | null)[] = [];
    const refresh = registerPointer(
      map,
      popup,
      spots,
      { setHovered: () => undefined } as unknown as PlaceLayers,
      {
        feature: (pick) => log.push(`feature ${pick.featureId}`),
        group: () => log.push('group'),
        place: () => log.push('place'),
      },
      {
        covered: () => covered,
        keyboard: () => keyboard,
        pointed: (f) => told.push(f && f.featureId),
      },
    );
    const event = { point: { x: 1, y: 2 }, lngLat: { lng: 25, lat: 45 } };
    return {
      told,
      log,
      asked,
      fire: (type: string) => handlers.get(type)!(event),
      over: (featureId: string | null) => {
        feature = featureId === null ? null : { layerId: 'l', featureId };
        handlers.get('mousemove')!(event);
      },
      onGroup: () => (group = true),
      cover: () => (covered = true),
      refresh,
      close: () => (isOpen = false),
      useKeyboard: () => (keyboard = true),
    };
  }

  it('names the feature under the mouse once per change, and none when it leaves', () => {
    const { told, over, fire } = setup();
    over('a');
    over('a');
    over('b');
    over(null);
    over('b');
    fire('mouseout');
    fire('mouseout');
    expect(told).toEqual(['a', 'b', null, 'b', null]);
  });

  it('takes the mouse events after a touch for the touch, which points at nothing', () => {
    const { told, over, fire } = setup();
    fire('touchstart');
    over('a');
    expect(told).toEqual([]);
  });

  it('opens a group and selects a single feature', () => {
    const { log, fire, onGroup } = setup();
    fire('click');
    onGroup();
    fire('click');
    expect(log).toEqual(['feature a', 'no tooltip', 'group']);
  });

  it('makes the open tooltip anew where it stands when what it says changed under a resting pointer', () => {
    const { log, over, fire, refresh, close, useKeyboard } = setup();
    refresh();
    expect(log).toEqual([]); // the pointer has shown none yet
    over('a');
    refresh();
    expect(log).toEqual(['tooltip', 'content at 25,45']);
    close();
    refresh(); // closed with Escape: it does not come back
    over('a');
    useKeyboard();
    refresh(); // the keyboard's own
    expect(log).toEqual(['tooltip', 'content at 25,45', 'tooltip']);
    fire('mouseout');
    refresh();
    expect(log.at(-1)).toBe('no tooltip');
  });

  it('leaves the place when the pointer does, and takes a tap for a choice', () => {
    const { asked, over, fire } = setup();
    over('a');
    fire('mouseout');
    fire('touchstart');
    over('a');
    expect(asked).toEqual(['pointed', 'left', 'chosen']);
  });

  it('shows no tooltip beside the list of a group', () => {
    const { log, asked, over, cover } = setup();
    cover();
    over('a');
    expect(log).toEqual(['no tooltip']);
    expect(asked).toEqual(['left']);
  });
});
