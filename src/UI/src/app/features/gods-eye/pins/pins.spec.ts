import { PinRef } from './gods-eye-pins.service';
import {
  featureName,
  formatPins,
  PIN_LIMIT,
  parsePins,
  pinKey,
  pinView,
  placeValue,
  rowsInView,
  unionBox,
} from './pins';

describe('pins link', () => {
  const pins: PinRef[] = [
    { kind: 'place', id: 'RO_1' },
    { kind: 'feature', layerId: 'ro-stations', id: 's1' },
  ];

  it('writes places as p:<id> and features as f:<layer>:<id>, in order', () => {
    expect(formatPins(pins)).toBe('p:RO_1,f:ro-stations:s1');
    expect(formatPins([])).toBeNull();
  });

  it('round-trips ids holding the separators', () => {
    const odd: PinRef[] = [
      { kind: 'place', id: 'a,b:c%d' },
      { kind: 'feature', layerId: 'x:y', id: 'id,1%' },
    ];
    const text = formatPins(odd)!;
    expect(text.split(',').length).toBe(2);
    expect(parsePins(text)).toEqual(odd);
  });

  it('drops what is not a pin, repeats, and what is beyond the limit', () => {
    expect(parsePins('p:A,p:A,x:B,f:L,f:L:1:2,p:,f::1,junk,p:C')).toEqual([
      { kind: 'place', id: 'A' },
      { kind: 'place', id: 'C' },
    ]);
    expect(parsePins(undefined)).toEqual([]);
    const many = Array.from({ length: PIN_LIMIT + 5 }, (_, i) => `p:P${i}`).join(',');
    expect(parsePins(many).length).toBe(PIN_LIMIT);
  });

  it('keys places and features apart', () => {
    expect(pinKey({ kind: 'place', id: 'x' })).not.toBe(
      pinKey({ kind: 'feature', layerId: 'x', id: 'x' }),
    );
  });
});

describe('pin rows', () => {
  it('names a feature by its name property, else by its layer and id', () => {
    expect(featureName({ name: ' Hilltop ' }, 'Stations', 's1')).toBe('Hilltop');
    expect(featureName({ name: '' }, 'Stations', 's1')).toBe('Stations s1');
    expect(featureName(undefined, 'Stations', 's1')).toBe('Stations s1');
  });

  it('puts a box in, out of or unknown against the view', () => {
    expect(pinView([0, 0, 1, 1], [0.5, 0.5, 2, 2])).toBe('in');
    expect(pinView([5, 5, 6, 6], [0.5, 0.5, 2, 2])).toBe('out');
    expect(pinView(null, [0, 0, 1, 1])).toBe('unknown');
    expect(pinView([0, 0, 1, 1], null)).toBe('unknown');
  });

  it('adds the view state to each row', () => {
    const row = {
      pin: { kind: 'place', id: 'A' } as PinRef,
      key: 'p:A',
      name: 'A',
      chip: '',
      icon: null,
      value: null,
      layerOff: false,
      box: [0, 0, 1, 1] as [number, number, number, number],
    };
    expect(rowsInView([row], [0, 0, 2, 2])[0].view).toBe('in');
    expect(rowsInView([row], null)[0].view).toBe('unknown');
  });

  it('joins the known boxes and counts them', () => {
    expect(unionBox([null, null])).toBeNull();
    expect(unionBox([[0, 1, 2, 3], null, [-1, 0, 1, 5]])).toEqual({
      known: 2,
      box: [-1, 0, 2, 5],
    });
  });

  it('says a value, a coverage gap or no value for a place', () => {
    const values = new Map([
      ['A', 5],
      ['B', 0],
    ]);
    const fmt = (v: number) => `${v} people`;
    const why = () => 'none mapped';
    expect(placeValue('A', values, new Set(), fmt, why, '2024')).toEqual({
      kind: 'value',
      text: '5 people',
      period: '2024',
    });
    expect(placeValue('B', values, new Set(['B']), fmt, why, '2024')).toEqual({
      kind: 'gap',
      reason: 'none mapped',
    });
    expect(placeValue('Z', values, new Set(), fmt, why, '2024')).toEqual({ kind: 'none' });
  });
});
