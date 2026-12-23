import { LayerSet, layerSets, pressSet, SetRecords, setState, withoutKey } from './layer-sets';

const set = (id: string, keys: string[]): LayerSet => ({
  id,
  label: id,
  about: '',
  icon: 'layers',
  keys,
});

const A = set('a', ['x', 'y']);
const B = set('b', ['y', 'z']);
const SETS = [A, B];

/** Presses a set and applies what it switches, as the finder does. */
function press(s: LayerSet, on: Set<string>, records: SetRecords) {
  const pressed = pressSet(SETS, s, on, records);
  const next = new Set(on);
  for (const key of pressed.keys) {
    if (pressed.to) {
      next.add(key);
    } else {
      next.delete(key);
    }
  }
  return { on: next, records: pressed.records };
}

describe('ready-made layer sets', () => {
  it('leaves out a set with a layer that cannot be switched here, and one without a name', () => {
    const figure = (id: string, label: string | null, layers: string[]) => ({
      id,
      label,
      layers,
      scheduled: ['trains'],
      live: ['q'],
      text: () => 'about',
    });
    const sets = layerSets(
      [figure('a', 'A', ['x']), figure('b', 'B', ['gone']), figure('c', null, ['x'])],
      new Set(['x', 'scheduled:trains', 'live:q']),
      () => 'layers',
    );
    expect(sets.map((s) => s.id)).toEqual(['a']);
    expect(sets[0].keys).toEqual(['x', 'scheduled:trains', 'live:q']);
  });

  it('switches its missing layers on, and off again only what it switched on', () => {
    let state = press(A, new Set(['x', 'other']), {});
    expect([...state.on].sort()).toEqual(['other', 'x', 'y']);
    expect(setState(A, state.on, state.records)).toBe('on');

    state = press(A, state.on, state.records);
    expect([...state.on].sort()).toEqual(['other', 'x']);
  });

  it('has nothing to switch off when its layers were all on already', () => {
    const on = new Set(['x', 'y']);
    expect(setState(A, on, {})).toBe('already');
    expect(pressSet(SETS, A, on, {}).keys).toEqual([]);
  });

  it('keeps a layer another set that is on needs, and that set switches it off later', () => {
    let state = press(A, new Set(), {});
    state = press(B, state.on, state.records);
    state = press(A, state.on, state.records);
    expect([...state.on].sort()).toEqual(['y', 'z']);
    expect(setState(B, state.on, state.records)).toBe('on');

    state = press(B, state.on, state.records);
    expect([...state.on]).toEqual([]);
  });

  it('forgets a layer the reader turned by hand', () => {
    const state = press(A, new Set(), {});
    const records = withoutKey(state.records, 'x');
    expect([...press(A, state.on, records).on]).toEqual(['x']);
  });
});
