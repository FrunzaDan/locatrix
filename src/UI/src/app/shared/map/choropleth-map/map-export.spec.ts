import { Map as MapLibreMap } from 'maplibre-gl';
import { mapImage } from './map-export';

/** The part of a map a download uses; `render` fires with every asked frame, `idle` when the test says so. */
function fakeMap(loaded: boolean) {
  const handlers = new Map<string, Set<() => void>>();
  const on = (event: string, handler: () => void): void => {
    handlers.set(event, (handlers.get(event) ?? new Set()).add(handler));
  };
  const off = (event: string, handler: () => void): void => {
    handlers.get(event)?.delete(handler);
  };
  const fire = (event: string): void => [...(handlers.get(event) ?? [])].forEach((h) => h());
  const map = {
    loaded: () => loaded,
    on,
    off,
    once: (event: string, handler: () => void) => {
      const run = (): void => {
        off(event, run);
        handler();
      };
      on(event, run);
    },
    triggerRepaint: () => fire('render'),
    getCanvas: () => ({
      toDataURL: () => 'data:image/png;base64,x',
      clientWidth: 300,
      clientHeight: 200,
    }),
  };
  return {
    map: map as unknown as MapLibreMap,
    fire,
    waiting: () => handlers.get('idle')?.size ?? 0,
  };
}

describe('mapImage', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  /** Starts a download; `taken` says whether it was made. */
  function download(map: MapLibreMap) {
    const state = { taken: false };
    const image = mapImage(map, document.createElement('div')).then((snapshot) => {
      state.taken = true;
      return snapshot;
    });
    return { state, image };
  }

  it('takes the picture once the icons just asked for are in, not before', async () => {
    const { map, fire, waiting } = fakeMap(false);
    const { state, image } = download(map);
    await vi.advanceTimersByTimeAsync(3000);
    expect(state.taken).toBe(false);
    fire('idle');
    expect(await image).toEqual({
      dataUrl: 'data:image/png;base64,x',
      width: 300,
      height: 200,
      attribution: '',
    });
    expect(waiting()).toBe(0);
  });

  it('waits for what is fading in on a loaded map, but not for vehicles that never stop', async () => {
    const { map } = fakeMap(true);
    const { state, image } = download(map);
    await vi.advanceTimersByTimeAsync(500);
    expect(state.taken).toBe(false);
    await vi.advanceTimersByTimeAsync(600);
    await image;
    expect(state.taken).toBe(true);
  });
});
