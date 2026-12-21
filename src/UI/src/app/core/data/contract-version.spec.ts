import {
  CONTRACT_VERSION,
  dataVersionMessage,
  DataVersionError,
  PREVIOUS_VERSION,
  readContract,
} from './contract-version';

describe('contract versions (ADR-0063)', () => {
  it('reads the current contract and the one before, and refuses the rest', () => {
    expect(readContract('a.json', { schemaVersion: CONTRACT_VERSION })).toBe('current');
    expect(readContract('a.json', { schemaVersion: PREVIOUS_VERSION })).toBe('previous');

    const newer = () => readContract('a.json', { schemaVersion: CONTRACT_VERSION + 1 });
    expect(newer).toThrow(DataVersionError);
    expect(newer).toThrow(/newer than the app/);
    expect(() => readContract('a.json', { schemaVersion: PREVIOUS_VERSION - 1 })).toThrow(/older/);
    expect(() => readContract('a.json', {})).toThrow(/older/);
    expect(() => readContract('a.json', { schemaVersion: null })).toThrow(DataVersionError);
    expect(() => readContract('a.json', { schemaVersion: String(CONTRACT_VERSION) })).toThrow(
      /older/,
    );
  });

  it('says whether the data is newer or older than the app', () => {
    expect(dataVersionMessage(new DataVersionError('a.json', 6, true))).toMatch(/newer/);
    expect(dataVersionMessage(new DataVersionError('a.json', 2, false))).toMatch(/older/);
  });
});
