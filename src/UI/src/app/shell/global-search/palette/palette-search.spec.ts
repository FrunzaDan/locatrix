import { searchEntry } from '../../../shared/indicators/search';
import { PaletteHit, pageHit, tabHit } from './palette-hits';
import {
  flatten,
  groupStep,
  moveActive,
  orderGroups,
  PaletteGroup,
  rankedSearch,
  RankedGroup,
} from './palette-search';

const collator = new Intl.Collator('en');
const hit = (name: string): PaletteHit =>
  tabHit({ id: name, label: name, link: { commands: ['/x'] } });

describe('palette search', () => {
  const entries = ['Cluj', 'Cluj-Napoca', 'Bistrița', 'Băile Clujului'].map((n) =>
    searchEntry(hit(n), n),
  );

  it('ranks folded matches (exact, prefix, word start), caps them and gives the best rank', () => {
    const { items, best } = rankedSearch(entries, 'CLUJ', 2, collator);
    expect(items.map((h) => h.name)).toEqual(['Cluj', 'Cluj-Napoca']);
    expect(best).toBe(0);
    expect(rankedSearch(entries, 'bistrita', 5, collator).items.map((h) => h.name)).toEqual([
      'Bistrița',
    ]);
    expect(rankedSearch(entries, 'clujului', 5, collator).best).toBe(2);
    expect(rankedSearch(entries, '  ', 5, collator)).toEqual({ items: [], best: null });
    expect(rankedSearch(entries, 'zzz', 5, collator)).toEqual({ items: [], best: null });
  });

  it('orders groups by their best match, ties in the fixed order, and drops empty ones', () => {
    const group = (kind: RankedGroup['kind'], best: number | null, n = 1): RankedGroup => ({
      kind,
      label: kind,
      hits: Array.from({ length: n }, (_, i) => hit(`${kind}${i}`)),
      best,
    });
    const ordered = orderGroups([
      group('tab', null, 0),
      group('place', 2),
      group('indicator', 1),
      group('dataset', 1),
      group('page', 0),
    ]);
    expect(ordered.map((g) => g.kind)).toEqual(['page', 'indicator', 'dataset', 'place']);
    expect(Object.keys(ordered[0])).toEqual(['kind', 'label', 'hits']);
  });

  it('moves the active result with wrapping, and jumps between groups', () => {
    expect(moveActive(0, 5, -1)).toBe(4);
    expect(moveActive(4, 5, 1)).toBe(0);
    expect(moveActive(2, 5, 1)).toBe(3);
    expect(moveActive(3, 0, 1)).toBe(0);

    const groups: PaletteGroup[] = [
      { kind: 'tab', label: 'a', hits: [hit('a0'), hit('a1')] },
      { kind: 'place', label: 'b', hits: [hit('b0'), hit('b1'), hit('b2')] },
      { kind: 'page', label: 'c', hits: [pageHit({ path: '/x', label: 'X', icon: 'map' }, 'g')] },
    ];
    expect(flatten(groups).length).toBe(6);
    expect(groupStep(groups, 0, 1)).toBe(2);
    expect(groupStep(groups, 3, 1)).toBe(5);
    expect(groupStep(groups, 5, 1)).toBe(0);
    // Up from inside a group: its first result; from a first result: the group before.
    expect(groupStep(groups, 3, -1)).toBe(2);
    expect(groupStep(groups, 2, -1)).toBe(0);
    expect(groupStep(groups, 0, -1)).toBe(5);
    expect(groupStep([], 0, 1)).toBe(0);
  });
});
