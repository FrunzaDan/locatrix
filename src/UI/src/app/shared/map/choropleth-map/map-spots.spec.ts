import { Map as MapLibreMap } from 'maplibre-gl';
import { HoverTrend } from '../../hover-card/hover-card';
import { PREVIEW_DELAY_MS } from '../../place-preview/place-preview';
import { FeatureLayers } from './feature-layers';
import { MapSpots } from './map-spots';
import { PlaceLayers } from './place-layers';
import { PlaceText } from './place-text';

const TREND: HoverTrend = { values: [1, 2, 3], label: '2019 to 2021' };
const map = {} as MapLibreMap;

describe('a place’s trend on its hover card (MapSpots)', () => {
  function setup() {
    /** The place and the feature under the pointer. */
    let place: string | null = null;
    let feature = false;
    let values = {};
    const asked: string[] = [];
    const answers: ((trend: HoverTrend | null) => void)[] = [];
    const spots = new MapSpots(
      {
        featureAt: () => (place === null ? undefined : { properties: { id: place } }),
      } as unknown as PlaceLayers,
      {
        featureAt: () =>
          feature
            ? { layer: { id: 'l', kind: 'point', describe: () => [] }, properties: { id: 'f' } }
            : null,
      } as unknown as FeatureLayers,
      {
        card: (id: string) => ({ title: id, lines: [] }),
        spokenName: (id: string) => id,
        rankOf: () => null,
      } as unknown as PlaceText,
      () => (id) => {
        asked.push(id);
        return new Promise((resolve) => answers.push(resolve));
      },
      () => values,
    );
    const at = (id: string | null, chosen?: boolean) => {
      place = id;
      feature = false;
      return spots.at(map, { x: 0, y: 0 }, chosen);
    };
    return {
      spots,
      asked,
      at,
      onFeature: () => {
        feature = true;
        spots.at(map, { x: 0, y: 0 });
      },
      newValues: () => (values = {}),
      answer: async (nth: number) => {
        answers[nth](TREND);
        await Promise.resolve();
      },
    };
  }
  const hasTrend = (spot: { element: HTMLElement } | null) =>
    !!spot!.element.querySelector('.lx-hc-trend');

  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('asks for none while the pointer crosses places, and once where it rests', async () => {
    const { asked, at, answer } = setup();
    for (const id of ['a', 'b', 'c']) {
      expect(at(id)!.element.textContent).toContain(id); // the card itself is there at once
      vi.advanceTimersByTime(PREVIEW_DELAY_MS - 1);
    }
    expect(asked).toEqual([]);
    const card = at('c'); // still moving, on the same place
    vi.advanceTimersByTime(1);
    expect(asked).toEqual(['c']);
    at('c');
    vi.advanceTimersByTime(PREVIEW_DELAY_MS * 2);
    expect(asked).toEqual(['c']);
    await answer(0);
    expect(hasTrend(card)).toBe(true);
    expect(at('c')).toBe(card);
  });

  it('asks for none once the pointer has left: the map, every place, or for a point on it', () => {
    const { spots, asked, at, onFeature } = setup();
    for (const away of [() => spots.leave(), () => at(null), onFeature]) {
      at('a');
      away();
      expect(vi.getTimerCount()).toBe(0);
    }
    vi.advanceTimersByTime(PREVIEW_DELAY_MS * 2);
    expect(asked).toEqual([]);
  });

  it('waits again on a place left too soon, and does not ask again for a card that has its trend', () => {
    const { spots, asked, at } = setup();
    const card = at('a');
    spots.leave();
    expect(at('a')).toBe(card);
    vi.advanceTimersByTime(PREVIEW_DELAY_MS);
    expect(asked).toEqual(['a']);
    spots.leave();
    expect(at('a')).toBe(card);
    vi.advanceTimersByTime(PREVIEW_DELAY_MS);
    expect(asked).toEqual(['a']);
  });

  it('asks at once for a place chosen by a tap or the keyboard', () => {
    const { asked, at } = setup();
    at('a', true);
    expect(asked).toEqual(['a']);
    at('b');
    at('b', true);
    expect(asked).toEqual(['a', 'b']);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('does not start the wait again when the values change under a resting pointer', () => {
    const { asked, at, newValues } = setup();
    at('a');
    vi.advanceTimersByTime(PREVIEW_DELAY_MS - 1);
    newValues();
    at('a');
    vi.advanceTimersByTime(1);
    expect(asked).toEqual(['a']);
    newValues();
    at('a'); // rested already: the new card's trend is asked for at once
    expect(asked).toEqual(['a', 'a']);
  });

  it('adds a trend that comes late to its own card only', async () => {
    const { at, answer } = setup();
    const first = at('a', true);
    const second = at('b');
    await answer(0);
    expect(hasTrend(first)).toBe(true);
    expect(hasTrend(second)).toBe(false);
  });
});
