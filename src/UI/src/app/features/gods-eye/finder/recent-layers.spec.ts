import {
  loadRecentLayers,
  parseRecentLayers,
  pushRecentLayer,
  RECENT_LAYERS_KEY,
  saveRecentLayers,
  shownRecentLayers,
} from './recent-layers';

describe('recent layers', () => {
  it('drops what is not a list of keys, never throwing', () => {
    expect(parseRecentLayers(null)).toEqual([]);
    expect(parseRecentLayers('{')).toEqual([]);
    expect(parseRecentLayers('{"a":1}')).toEqual([]);
    expect(parseRecentLayers('["a", 3, "", "a", "b"]')).toEqual(['a', 'b']);
  });

  it('puts the last one first, once', () => {
    expect(pushRecentLayer(['a', 'b'], 'b')).toEqual(['b', 'a']);
  });

  it('shows at most five that are known and off', () => {
    const layers = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((key) => ({ key, on: key === 'a' }));
    const shown = shownRecentLayers(['a', 'gone', 'b', 'c', 'd', 'e', 'f', 'g'], layers);
    expect(shown.map((l) => l.key)).toEqual(['b', 'c', 'd', 'e', 'f']);
  });

  it('works without storage and with a blocked one', () => {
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
    expect(loadRecentLayers(blocked)).toEqual([]);
    expect(loadRecentLayers(undefined)).toEqual([]);
    expect(() => saveRecentLayers(blocked, ['a'])).not.toThrow();
    expect(() => saveRecentLayers(blocked, [])).not.toThrow();
  });

  it('removes the key for an empty list', () => {
    saveRecentLayers(localStorage, ['a']);
    expect(localStorage.getItem(RECENT_LAYERS_KEY)).toBe('["a"]');
    saveRecentLayers(localStorage, []);
    expect(localStorage.getItem(RECENT_LAYERS_KEY)).toBeNull();
  });
});
