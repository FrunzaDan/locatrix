import { UrlWrites } from './map-url-state';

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
