import { licenceKind } from './licence-kind';

const l = (id: string, name: string, commercialUse: 'allowed' | 'not-allowed' | 'unconfirmed') => ({
  id,
  name,
  commercialUse,
});

describe('licenceKind', () => {
  it('is open for an attribution licence', () => {
    expect(licenceKind(l('CC-BY-4.0', 'Creative Commons Attribution 4.0', 'allowed'))).toBe('open');
  });
  it('is share-alike for ODbL and CC BY-SA', () => {
    expect(licenceKind(l('ODbL-1.0', 'Open Database License 1.0', 'allowed'))).toBe('share-alike');
    expect(licenceKind(l('CC-BY-SA-4.0', 'x', 'allowed'))).toBe('share-alike');
  });
  it('is non-commercial when commercial use is not allowed', () => {
    expect(licenceKind(l('x', 'y', 'not-allowed'))).toBe('non-commercial');
  });
  it('is not stated when unconfirmed', () => {
    expect(licenceKind(l('not-stated', 'Licence not stated', 'unconfirmed'))).toBe('not-stated');
  });
});
