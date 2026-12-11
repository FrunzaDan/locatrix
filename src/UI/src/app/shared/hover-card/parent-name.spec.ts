import { parentNameOf } from './parent-name';

describe('parentNameOf', () => {
  const places: Record<string, { name: string; parentId?: string }> = {
    RO: { name: 'Romania' },
    SB: { name: 'Sibiu', parentId: 'RO' },
    cisnadie: { name: 'Cisnădie', parentId: 'SB' },
  };
  const parentName = parentNameOf({ entity: (id: string) => places[id] as never });

  it('names a place’s parent, but not the country', () => {
    expect(parentName('cisnadie')).toBe('Sibiu');
    expect(parentName('SB')).toBeUndefined();
    expect(parentName('unknown')).toBeUndefined();
  });
});
