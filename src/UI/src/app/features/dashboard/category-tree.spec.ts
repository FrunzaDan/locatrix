import { CategoryInfo } from '../../interfaces/catalog';
import {
  categoryOptions,
  categoryPath,
  categoryScope,
  resolveCategory,
  sortByCategoryTree,
  topLevelCategory,
} from '../../core/stores/category-tree';
import { categoryTiles } from './dashboard-categories';

const infos: CategoryInfo[] = [
  { id: 'economy', name: 'Economy' },
  { id: 'environment', name: 'Environment' },
  { id: 'climate', name: 'Climate', parent: 'environment' },
  { id: 'hazards', name: 'Hazards', parent: 'environment' },
  { id: 'land', name: 'Land', aliases: ['administration'] },
  { id: 'civic', name: 'Civic' },
];

describe('category tree', () => {
  it('resolves an id, an alias, and refuses the unknown', () => {
    expect(resolveCategory('hazards', infos)).toBe('hazards');
    expect(resolveCategory('administration', infos)).toBe('land');
    expect(resolveCategory('nonsense', infos)).toBeNull();
    expect(resolveCategory(undefined, infos)).toBeNull();
    expect(resolveCategory('anything', [])).toBe('anything');
  });

  it('finds the top level and the scope of a filter', () => {
    expect(topLevelCategory('hazards', infos)).toBe('environment');
    expect(topLevelCategory('economy', infos)).toBe('economy');
    expect(categoryScope('environment', infos)).toEqual(['environment', 'climate', 'hazards']);
    expect(categoryScope('hazards', infos)).toEqual(['hazards']);
  });

  it('lists parents with children, only where datasets exist', () => {
    expect(categoryOptions(infos, ['economy', 'hazards', 'land'])).toEqual([
      { id: 'economy', depth: 0 },
      { id: 'environment', depth: 0 },
      { id: 'hazards', depth: 1 },
      { id: 'land', depth: 0 },
    ]);
    expect(categoryOptions([], ['b', 'a'])).toEqual([
      { id: 'a', depth: 0 },
      { id: 'b', depth: 0 },
    ]);
  });

  it('groups items in tree order and names the path', () => {
    const items = [{ c: 'land' }, { c: 'hazards' }, { c: 'economy' }, { c: 'environment' }];
    expect(sortByCategoryTree(items, (i) => i.c, infos).map((i) => i.c)).toEqual([
      'economy',
      'environment',
      'hazards',
      'land',
    ]);
    const name = (id: string) => infos.find((c) => c.id === id)?.name ?? id;
    expect(categoryPath('hazards', infos, name)).toBe('Environment › Hazards');
    expect(categoryPath('economy', infos, name)).toBe('Economy');
  });

  it('counts a child category in its parent tile', () => {
    const d = (category: string) => ({
      category,
      indicators: [],
      periods: [],
      geoLevels: [],
    });
    const tiles = categoryTiles(
      [d('environment'), d('hazards'), d('climate'), d('land')],
      [],
      infos,
    );
    expect(tiles.map((t) => [t.id, t.datasets])).toEqual([
      ['environment', 3],
      ['land', 1],
    ]);
  });
});
