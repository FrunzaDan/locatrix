import { closestLayers, FinderLayer, searchLayers } from './layer-search';

const layer = (key: string, title: string, over: Partial<FinderLayer> = {}): FinderLayer => ({
  key,
  title,
  category: 'Transport',
  description: '',
  kinds: [],
  words: [],
  icon: 'layers',
  on: false,
  ...over,
});

const LAYERS = [
  layer('stops', 'Public transport stops', {
    kinds: ['Bus stop', 'Tram stop'],
    description: 'Stops mapped by volunteers. Ticket offices are not listed.',
  }),
  layer('hospitals', 'Hospitals', { category: 'Health' }),
  layer('schools', 'Școli și grădinițe', { category: 'Învățământ', words: ['liceu'] }),
  layer('rivers', 'Rivers', { category: 'Environment' }),
];

const keys = (query: string) => searchLayers(LAYERS, query).map((m) => m.layer.key);

describe('layer search', () => {
  it('finds nothing for an empty query', () => {
    expect(keys('  ')).toEqual([]);
  });

  it('ignores case and diacritics', () => {
    expect(keys('SCOLI')).toEqual(['schools']);
    expect(keys('gradinite')).toEqual(['schools']);
    expect(keys('invatamant')).toEqual(['schools']);
  });

  it('forgives a typo', () => {
    expect(keys('hosptials')).toEqual(['hospitals']);
  });

  it('finds a layer by a kind of its legend and says which', () => {
    expect(searchLayers(LAYERS, 'tram stop')[0]).toEqual({
      layer: LAYERS[0],
      reason: { via: 'kind', text: 'Tram stop' },
    });
  });

  it('finds a layer by another word for it and says which', () => {
    expect(searchLayers(LAYERS, 'liceu')[0].reason).toEqual({ via: 'word', text: 'liceu' });
  });

  it('finds words of a description, with the sentence that has them, never inside a word', () => {
    expect(searchLayers(LAYERS, 'ticket')[0].reason).toEqual({
      via: 'description',
      text: 'Ticket offices are not listed.',
    });
    expect(keys('unteers')).toEqual([]);
    expect(keys('no')).toEqual([]);
  });

  it('puts a title before a category', () => {
    const layers = [layer('a', 'Roads', { category: 'Health' }), layer('b', 'Health centres')];
    expect(searchLayers(layers, 'health').map((m) => m.layer.key)).toEqual(['b', 'a']);
  });

  it('leaves out matches that need a typo when another matched as typed', () => {
    const layers = [layer('a', 'Rivers'), layer('b', 'Divers')];
    expect(searchLayers(layers, 'rivers').map((m) => m.layer.key)).toEqual(['a']);
  });

  it('offers the closest names when nothing matches', () => {
    expect(keys('hspls')).toEqual([]);
    expect(closestLayers(LAYERS, 'hspls')[0]).toBe('Hospitals');
  });
});
