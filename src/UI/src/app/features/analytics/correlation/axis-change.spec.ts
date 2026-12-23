import { firstValueFrom } from 'rxjs';
import { ObservationIndex } from '../../../shared/analytics/observation-index';
import { BrokenSeries, FROST, FROST_FLAG } from '../../../testing/broken-series';
import { changesAcross } from './axis-change';

async function setup(asBefore: readonly string[] = []) {
  const source = new BrokenSeries(asBefore);
  const catalog = await firstValueFrom(source.catalog());
  const input = async (id: string, from: string, to: string) => {
    const dataset = catalog.datasets.find((d) => d.id === id)!;
    return {
      index: new ObservationIndex(await firstValueFrom(source.observations(id))),
      option: { dataset, indicator: dataset.indicators[0] },
      from,
      to,
    };
  };
  const at = (i: number) => new Map(Object.entries(FROST).map(([id, v]) => [id, v[i]]));
  return { input, at };
}

describe('changesAcross', () => {
  it('leaves out every place whose change crosses the break, with why and a start', async () => {
    const { input, at } = await setup();
    const change = { from: '2022', to: '2025' };
    const across = changesAcross([await input('xx-frost', '2022', '2025')], change, at(1), at(4));
    expect(across.places.size).toBe(6);
    expect(across.why?.start).toBe('2023');
    expect(across.why?.text).toContain(FROST_FLAG);
  });

  it('leaves out nothing within one method, nor for a dataset without a break', async () => {
    const { input, at } = await setup();
    const change = { from: '2023', to: '2025' };
    const within = changesAcross([await input('xx-frost', '2023', '2025')], change, at(2), at(4));
    expect(within).toEqual({ places: new Set(), why: null });
    const other = await input('xx-population', '2022', '2025');
    expect(changesAcross([other], change, at(1), at(4)).why).toBeNull();
  });

  it('reads the second indicator of a computed axis too, and only the places with both values', async () => {
    const { input, at } = await setup(['XX2']);
    const inputs = [
      await input('xx-population', '2022', '2025'),
      await input('xx-frost', '2022', '2025'),
      { index: undefined, option: undefined, from: null, to: null },
    ];
    const start = at(1);
    start.delete('XX5');
    const across = changesAcross(inputs, { from: '2022', to: '2025' }, start, at(4));
    expect([...across.places].sort()).toEqual(['XX', 'XX1', 'XX3', 'XX4']);
  });
});
