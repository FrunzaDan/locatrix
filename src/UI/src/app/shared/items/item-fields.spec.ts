import { fieldText } from './item-fields';

describe('fieldText', () => {
  it('writes a status the source has only a code for in words, and leaves the source’s own text alone', () => {
    expect(fieldText('status', 'attached structure')).toBe('attached to another school');
    expect(fieldText('status', 'legal entity')).toBe('legal entity');
    expect(fieldText('status', 'Finalizat')).toBe('Finalizat');
  });
});
