import { TestBed } from '@angular/core/testing';
import type { Map as MapLibreMap } from 'maplibre-gl';
import { BoundaryCollection } from '../../../interfaces/geography';
import { quantileScale, referenceScale } from '../../colour/color-scale';
import { PARENT_NAME } from '../../hover-card/parent-name';
import { PREVIEW_DELAY_MS } from '../../place-preview/place-preview';
import { ChoroplethMapComponent } from './choropleth-map.component';

describe('map keyboard and screen reader use', () => {
  const boundaries: BoundaryCollection = {
    type: 'FeatureCollection',
    features: [
      ['XX1', 'North'],
      ['XX2', 'South'],
      ['XX3', 'West'],
    ].map(([id, name]) => ({
      type: 'Feature' as const,
      id,
      properties: { id, name },
      geometry: { type: 'Polygon' as const, coordinates: [] },
    })),
  };
  const values = new Map([
    ['XX1', 100],
    ['XX2', 200],
  ]);
  const key = (k: string) => ({ key: k, altKey: false, ctrlKey: false, metaKey: false });

  async function render() {
    const fixture = TestBed.createComponent(ChoroplethMapComponent);
    const ref = fixture.componentRef;
    ref.setInput('boundaries', boundaries);
    ref.setInput('values', values);
    ref.setInput('scale', quantileScale([...values.values()]));
    ref.setInput('format', (v: number) => `${v} people`);
    ref.setInput('flagOf', (id: string) => (id === 'XX1' ? 'provisional' : null));
    await fixture.whenStable();
    const requested: string[] = [];
    fixture.componentInstance.placeRequested.subscribe((id) => requested.push(id));
    const el = fixture.nativeElement as HTMLElement;
    return {
      fixture,
      map: fixture.componentInstance,
      requested,
      said: () => el.querySelector('[role="status"][aria-live="polite"]')!.textContent!.trim(),
      select: async (id: string | null) => {
        ref.setInput('selectedId', id);
        await fixture.whenStable();
      },
    };
  }

  it('asks for no trend once it is destroyed', async () => {
    TestBed.overrideProvider(PARENT_NAME, { useValue: () => null });
    const { fixture, map } = await render();
    const asked: string[] = [];
    fixture.componentRef.setInput('hoverTrend', (id: string) => {
      asked.push(id);
      return null;
    });
    await fixture.whenStable();
    const drawn = {
      getLayer: () => ({}),
      queryRenderedFeatures: () => [{ properties: { id: 'XX1' } }],
    } as unknown as MapLibreMap;
    vi.useFakeTimers();
    try {
      expect(map['spots'].at(drawn, { x: 0, y: 0 })!.text).toContain('North');
      vi.advanceTimersByTime(PREVIEW_DELAY_MS);
      expect(asked).toEqual(['XX1']);
      map['spots'].leave();
      fixture.componentRef.setInput('values', new Map([['XX1', 300]])); // a new card, still without its trend
      map['spots'].at(drawn, { x: 0, y: 0 });
      fixture.destroy();
      vi.advanceTimersByTime(PREVIEW_DELAY_MS);
      expect(asked).toEqual(['XX1']);
    } finally {
      vi.useRealTimers();
    }
  });

  it('says which place was selected, with its value, flag and rank in words', async () => {
    const { said, select } = await render();
    expect(said()).toBe('');
    await select('XX1');
    expect(said()).toBe('Selected North: 100 people (provisional); 2nd highest of 2.');
    await select('XX3');
    expect(said()).toBe('Selected West: No data.');
    await select(null);
    expect(said()).toBe('Selection cleared.');
  });

  it('says better or worse than the reference and ranks the best first for an indicator with a direction', async () => {
    const { fixture, said, select } = await render();
    fixture.componentRef.setInput(
      'scale',
      referenceScale([...values.values()], {
        value: 150,
        label: 'Testland',
        direction: 'lower-is-better',
      }),
    );
    fixture.componentRef.setInput('direction', 'lower-is-better');
    await select('XX1');
    expect(said()).toBe(
      'Selected North: 100 people (provisional); Better than Testland (150 people); best of 2.',
    );
  });

  it('moves to the next and previous place in rank order with N and P, then to places without a value', async () => {
    const { map, requested, select } = await render();
    const press = (k: string) => map['keyboard'].handleKey(key(k));
    expect(press('n')).toBe(true);
    expect(requested).toEqual(['XX2']); // highest value first
    await select('XX2');
    press('N');
    await select('XX1');
    press('n');
    await select('XX3');
    press('n');
    expect(requested).toEqual(['XX2', 'XX1', 'XX3', 'XX2']); // West has no value: last, then wrap
    await select('XX2');
    press('p');
    expect(requested.at(-1)).toBe('XX3');
  });

  it('steps a quick second key from the place the first asked for, before the page passes it back', async () => {
    const { map, requested, select } = await render();
    const press = (k: string) => map['keyboard'].handleKey(key(k));
    await select('XX1');
    press('n'); // XX1 → XX3, not yet shown
    press('p'); // from XX3 (asked for), not from XX1 (still shown): back to XX1
    expect(requested).toEqual(['XX3', 'XX1']);
    press('p'); // the request is still pending: from XX1 → XX2
    expect(requested.at(-1)).toBe('XX2');
    await select('XX2');
    press('n'); // caught up: from the place shown
    expect(requested.at(-1)).toBe('XX1');
  });

  it('leaves the camera keys to MapLibre and ignores keys with modifiers', async () => {
    const { map, requested } = await render();
    expect(map['keyboard'].handleKey(key('ArrowLeft'))).toBe(false);
    expect(map['keyboard'].handleKey(key('+'))).toBe(false);
    expect(map['keyboard'].handleKey({ ...key('n'), ctrlKey: true })).toBe(false);
    expect(requested).toEqual([]);
  });

  // The dialog itself needs WebGL (no map, no keys): e2e/map-keys-help.spec.ts opens and closes it in a browser.
  it('takes ? as the key for the list of keys, and closing it returns focus to what opened it', async () => {
    const { map } = await render();
    const opener = document.createElement('button');
    document.body.append(opener);
    expect(map['help'].open()).toBe(false);
    expect(map['keyboard'].handleKey(key('?'))).toBe(true);
    expect(map['help'].open()).toBe(true);
    map['help'].close();
    expect(map['help'].open()).toBe(false);
    map['help'].toggle(opener);
    expect(map['help'].open()).toBe(true);
    map['help'].close();
    expect(document.activeElement).toBe(opener);
    opener.remove();
  });

  it('orders places by name and gives no rank in bivariate mode, where the values are colour cells', async () => {
    const { fixture, map, requested, said, select } = await render();
    fixture.componentRef.setInput('describePlace', (id: string) => [`Both values of ${id}`]);
    await fixture.whenStable();
    map['keyboard'].handleKey(key('n'));
    expect(requested).toEqual(['XX1']); // North, South, West
    await select('XX2');
    expect(said()).toBe('Selected South: Both values of XX2.');
  });

  it('uses the page’s place names when the boundaries are tiles', async () => {
    const { fixture, said, select } = await render();
    fixture.componentRef.setInput('boundaries', {
      url: 'https://example.org/b.pmtiles',
      layer: 'lau',
      ids: ['XX1', 'XX2', 'XX3'],
    });
    fixture.componentRef.setInput('placeName', (id: string) => `Place ${id}`);
    await select('XX2');
    expect(said()).toBe('Selected Place XX2: 200 people; highest of 2.');
  });
});
