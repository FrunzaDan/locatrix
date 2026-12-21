import { parseStandouts, standoutsParams } from './standouts-url-state';

describe('Stand-outs URL state', () => {
  it('round-trips the selected place with the other keys', () => {
    const query = {
      soind: 'xx-doctors/doctors',
      solevel: 'nuts3',
      soperiod: '2024',
      sodir: 'above',
      soplace: 'XX1',
    };
    const state = parseStandouts(query);
    expect(state.place).toBe('XX1');
    expect(standoutsParams(state)).toEqual(query);
  });

  it('writes null, not a key, when no place is selected', () => {
    const state = parseStandouts({ soind: 'a/b' });
    expect(state.place).toBeNull();
    expect(standoutsParams(state).soplace).toBeNull();
    expect(parseStandouts({ soplace: '' }).place).toBeNull();
  });
});
