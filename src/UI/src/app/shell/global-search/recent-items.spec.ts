import {
  loadRecent,
  parseRecent,
  pushRecent,
  RECENT_LIMIT,
  RECENT_STORAGE_KEY,
  RecentItem,
  saveRecent,
} from './recent-items';

describe('recent items', () => {
  it('reads nothing from empty, broken or foreign storage content', () => {
    expect(parseRecent(null)).toEqual([]);
    expect(parseRecent('not json')).toEqual([]);
    expect(parseRecent('{"kind":"place"}')).toEqual([]);
    expect(parseRecent('[1,null,{"kind":"x","id":"a"},{"kind":"place","id":""}]')).toEqual([]);
  });

  it('keeps only kind and id of valid entries, without repeats', () => {
    const raw = JSON.stringify([
      { kind: 'place', id: 'A', typed: 'secret' },
      { kind: 'place', id: 'A' },
      { kind: 'dataset', id: 'A' },
    ]);
    expect(parseRecent(raw)).toEqual([
      { kind: 'place', id: 'A' },
      { kind: 'dataset', id: 'A' },
    ]);
  });

  it('also keeps indicators and categories, but not pages or over-long ids', () => {
    const raw = JSON.stringify([
      { kind: 'indicator', id: 'xx-pop/population' },
      { kind: 'category', id: 'environment' },
      { kind: 'page', id: '/explore' },
      { kind: 'place', id: 'x'.repeat(201) },
    ]);
    expect(parseRecent(raw)).toEqual([
      { kind: 'indicator', id: 'xx-pop/population' },
      { kind: 'category', id: 'environment' },
    ]);
  });

  it('puts the newest first, moves a repeat to the front and keeps the last eight', () => {
    let list: readonly RecentItem[] = [];
    for (let i = 0; i < 10; i++) {
      list = pushRecent(list, { kind: 'place', id: `P${i}` });
    }
    expect(list.length).toBe(RECENT_LIMIT);
    expect(list[0].id).toBe('P9');
    list = pushRecent(list, { kind: 'place', id: 'P4' });
    expect(list.map((i) => i.id)).toEqual(['P4', 'P9', 'P8', 'P7', 'P6', 'P5', 'P3', 'P2']);
  });

  it('stores and clears the list, and survives a blocked storage', () => {
    const data = new Map<string, string>();
    const storage = {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v),
      removeItem: (k: string) => void data.delete(k),
    };
    saveRecent(storage, [{ kind: 'dataset', id: 'D' }]);
    expect(loadRecent(storage)).toEqual([{ kind: 'dataset', id: 'D' }]);
    saveRecent(storage, []);
    expect(data.has(RECENT_STORAGE_KEY)).toBe(false);
    const blocked = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
      removeItem: () => {
        throw new Error('blocked');
      },
    };
    expect(loadRecent(blocked)).toEqual([]);
    expect(() => saveRecent(blocked, [{ kind: 'place', id: 'X' }])).not.toThrow();
  });
});
