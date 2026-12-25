import {
  checkContract,
  CONTRACT_VERSION,
  dataVersionMessage,
  DataVersionError,
} from './contract-version';

describe('contract versions (ADR-0063)', () => {
  it('reads the current contract and refuses the rest', () => {
    expect(() => checkContract('a.json', { schemaVersion: CONTRACT_VERSION })).not.toThrow();

    const newer = () => checkContract('a.json', { schemaVersion: CONTRACT_VERSION + 1 });
    expect(newer).toThrow(DataVersionError);
    expect(newer).toThrow(/newer than the app/);
    expect(() => checkContract('a.json', { schemaVersion: CONTRACT_VERSION - 1 })).toThrow(/older/);
    expect(() => checkContract('a.json', {})).toThrow(/older/);
    expect(() => checkContract('a.json', { schemaVersion: null })).toThrow(DataVersionError);
    expect(() => checkContract('a.json', { schemaVersion: String(CONTRACT_VERSION) })).toThrow(
      /older/,
    );
  });

  it('says whether the data is newer or older than the app', () => {
    expect(dataVersionMessage(new DataVersionError('a.json', 6, true))).toMatch(/newer/);
    expect(dataVersionMessage(new DataVersionError('a.json', 2, false))).toMatch(/older/);
  });
});
