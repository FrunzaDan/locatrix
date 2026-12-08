import { OverlayInfo } from '../../interfaces/catalog';
import { OverlayEntry } from './overlay-entry';
import { groupOverlays } from './overlay-groups';

function entry(id: string, category: string, active = false): OverlayEntry {
  return { info: { id, category } as OverlayInfo, active } as OverlayEntry;
}

describe('groupOverlays', () => {
  const categories = [
    { id: 'b', name: 'Bee' },
    { id: 'a', name: 'Ay' },
  ];
  const name = (id: string) => categories.find((c) => c.id === id)?.name ?? id;

  it('lists groups in the catalog category order, overlays in their own order', () => {
    const groups = groupOverlays(
      [entry('o1', 'a'), entry('o2', 'b'), entry('o3', 'a')],
      categories,
      name,
    );
    expect(groups.map((g) => g.id)).toEqual(['b', 'a']);
    expect(groups[1].entries.map((e) => e.info.id)).toEqual(['o1', 'o3']);
    expect(groups[0].name).toBe('Bee');
  });

  it('counts the overlays that are on', () => {
    const groups = groupOverlays(
      [entry('o1', 'a', true), entry('o2', 'a'), entry('o3', 'a', true)],
      categories,
      name,
    );
    expect(groups[0].on).toBe(2);
  });

  it('puts a category the catalog does not name last, and drops empty categories', () => {
    const groups = groupOverlays([entry('o1', 'zz'), entry('o2', 'a')], categories, name);
    expect(groups.map((g) => g.id)).toEqual(['a', 'zz']);
    expect(groups[1].name).toBe('zz');
  });
});
