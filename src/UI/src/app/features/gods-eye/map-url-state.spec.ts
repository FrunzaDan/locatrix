import {
  formatFeatureRef,
  formatMeasureRefs,
  formatView,
  parseFeatureRef,
  parseMeasureRefs,
  parseOpacity,
  parseView,
  UrlWrites,
} from './map-url-state';

describe('UrlWrites', () => {
  it('takes a link value changed to the one written last as the echo of that write', () => {
    const writes = new UrlWrites();
    writes.remember({ place: 'A', period: null });
    expect(writes.isEcho({ place: undefined }, { place: 'A' })).toBe(true);
    expect(writes.isEcho({ period: '2020' }, { period: undefined })).toBe(true);
  });

  it('takes any other change as coming from outside, and no change as no echo', () => {
    const writes = new UrlWrites();
    expect(writes.isEcho({ place: undefined }, { place: 'A' })).toBe(false); // nothing written yet
    writes.remember({ place: 'B' });
    expect(writes.isEcho({ place: undefined }, { place: 'A' })).toBe(false);
    expect(writes.isEcho({ place: 'B' }, { place: 'B' })).toBe(false);
  });

  it('takes several values as an echo only when every changed one is the one written', () => {
    const writes = new UrlWrites();
    writes.remember({ values: 'capita', from: null, pop: 'x/population' });
    const before = { values: undefined, from: undefined, pop: undefined };
    expect(writes.isEcho(before, { values: 'capita', from: undefined, pop: 'x/population' })).toBe(
      true,
    );
    expect(writes.isEcho(before, { values: 'capita', from: '2020', pop: 'x/population' })).toBe(
      false,
    );
  });

  it('takes no change as an echo once it forgot what it wrote (a link from outside, back and forward)', () => {
    const writes = new UrlWrites();
    writes.remember({ layer: 'a/x', overlays: null });
    writes.forget();
    expect(writes.isEcho({ layer: 'b/y' }, { layer: 'a/x' })).toBe(false);
    expect(writes.isEcho({ overlays: 'stations' }, { overlays: undefined })).toBe(false);
  });

  it('follows the link, except its echo, which keeps the choice made since (checked by `keep`)', () => {
    const writes = new UrlWrites();
    const follow = writes.follow<{ period: string | undefined }, string[], string | undefined>(
      ({ period }, periods) => (period && periods.includes(period) ? period : periods[0]),
      (previous, periods) => (previous && periods.includes(previous) ? previous : periods[0]),
    );
    const periods = ['2024', '2023', '2022'];
    const first = { link: { period: '2022' }, deps: periods };
    expect(follow(first)).toBe('2022');

    // The player shows 2023, then 2024; the router hands back 2023 after 2024 was chosen.
    writes.remember({ period: '2023' });
    const echo = { link: { period: '2023' }, deps: periods };
    expect(follow(echo, { source: first, value: '2024' })).toBe('2024');
    // A period no longer offered falls back to the latest.
    expect(follow({ ...echo, deps: ['2021'] }, { source: first, value: '2024' })).toBe('2021');
    // A link from outside wins.
    expect(
      follow({ link: { period: '2022' }, deps: periods }, { source: echo, value: '2024' }),
    ).toBe('2022');
  });
});

describe('map URL state', () => {
  it('round-trips a selected map feature', () => {
    expect(parseFeatureRef('ro-earthquakes/us7000tyw8')).toEqual({
      layerId: 'ro-earthquakes',
      featureId: 'us7000tyw8',
    });
    expect(formatFeatureRef({ layerId: 'a', featureId: 'b/c' })).toBe('a/b/c');
    expect(parseFeatureRef('a/b/c')).toEqual({ layerId: 'a', featureId: 'b/c' });
    expect(parseFeatureRef('nofeature')).toBeNull();
    expect(parseFeatureRef('/x')).toBeNull();
    expect(parseFeatureRef('x/')).toBeNull();
    expect(formatFeatureRef(null)).toBeNull();
  });

  it('round-trips overlay measures, ignoring malformed entries', () => {
    const refs = parseMeasureRefs('aq:pm10Mean,bad,:x,y:,aq:no2Mean,quakes:magnitude');
    expect([...refs]).toEqual([
      ['aq', 'no2Mean'],
      ['quakes', 'magnitude'],
    ]);
    expect(formatMeasureRefs(refs)).toBe('aq:no2Mean,quakes:magnitude');
    expect(formatMeasureRefs(new Map())).toBeNull();
    expect(parseMeasureRefs(undefined).size).toBe(0);
  });

  it('round-trips a view and rejects invalid ones', () => {
    const view = parseView('24.97,45.94,6.2');
    expect(view).toEqual({ center: [24.97, 45.94], zoom: 6.2, pitch: 0, bearing: 0 });
    expect(formatView(view!)).toBe('24.97,45.94,6.2');
    expect(formatView({ center: [1, 2], zoom: 15, pitch: 60, bearing: -20 })).toBe('1,2,15,60,-20');
    expect(parseView('200,0,5')).toBeNull();
    expect(parseView('a,b,c')).toBeNull();
    expect(parseView('1,2')).toBeNull();
  });

  it('clamps opacity to the slider range', () => {
    expect(parseOpacity('0.5')).toBe(0.5);
    expect(parseOpacity('5')).toBe(1);
    expect(parseOpacity('0')).toBe(0.1);
    expect(parseOpacity('0.15')).toBe(0.15);
    // A link written before the UX wave keeps its opacity.
    expect(parseOpacity('0.4')).toBe(0.4);
    expect(parseOpacity('x')).toBe(0.2);
    expect(parseOpacity(undefined)).toBe(0.2);
  });
});
