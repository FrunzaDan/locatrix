import { hatchImage } from './place-paint';

describe('map colours in dark mode (D12)', () => {
  it('hatches coverage gaps in a light grey on the dark map', () => {
    const light = hatchImage();
    const dark = hatchImage('dark');
    const firstInk = (data: Uint8Array) => [...data.slice(0, 3)];
    expect(firstInk(light.data)).toEqual([0x66, 0x66, 0x66]);
    expect(firstInk(dark.data)).toEqual([0xbd, 0xbd, 0xbd]);
    expect(dark.width).toBe(8);
  });
});
