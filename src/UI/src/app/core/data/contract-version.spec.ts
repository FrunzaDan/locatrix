import {
  codesOf,
  CONTRACT_VERSION,
  currentGeography,
  dataVersionMessage,
  DataVersionError,
  PREVIOUS_VERSION,
  readContract,
  schemeOfMember,
} from './contract-version';
import { GeographyArtifact } from '../../interfaces/geography';

describe('contract versions (ADR-0063)', () => {
  it('reads the current contract and the kind’s version before, and refuses the rest', () => {
    expect(readContract('a.json', { schemaVersion: CONTRACT_VERSION }, PREVIOUS_VERSION.none)).toBe(
      'current',
    );
    expect(readContract('a.json', {}, PREVIOUS_VERSION.none)).toBe('previous');
    expect(readContract('catalog.json', { schemaVersion: 3 }, PREVIOUS_VERSION.catalog)).toBe(
      'previous',
    );
    expect(readContract('checks.json', { schemaVersion: 1 }, PREVIOUS_VERSION.own)).toBe(
      'previous',
    );

    const newer = () => readContract('a.json', { schemaVersion: 5 }, PREVIOUS_VERSION.none);
    expect(newer).toThrow(DataVersionError);
    expect(newer).toThrow(/newer than the app/);
    // A kind that had a version before: a file without one is not of either contract.
    expect(() => readContract('checks.json', {}, PREVIOUS_VERSION.own)).toThrow(/older/);
    expect(() => readContract('a.json', { schemaVersion: '4' }, PREVIOUS_VERSION.none)).toThrow(
      /older/,
    );
    expect(() =>
      readContract('catalog.json', { schemaVersion: 2 }, PREVIOUS_VERSION.catalog),
    ).toThrow(/older/);
  });

  it('reads a kind new in this contract only at this contract', () => {
    expect(
      readContract(
        'content/XF.json',
        { schemaVersion: CONTRACT_VERSION },
        PREVIOUS_VERSION.newKind,
      ),
    ).toBe('current');
    expect(() => readContract('content/XF.json', {}, PREVIOUS_VERSION.newKind)).toThrow(/older/);
    expect(() =>
      readContract('content/XF.json', { schemaVersion: null }, PREVIOUS_VERSION.newKind),
    ).toThrow(DataVersionError);
  });

  it('names a scheme after a member of the old codes object', () => {
    expect(schemeOfMember('nuts')).toBe('nuts');
    expect(schemeOfMember('countyCode')).toBe('county-code');
    expect(schemeOfMember('ochaPcode')).toBe('ocha-pcode');
  });

  it('maps the old codes object to the list in the file order, without empty codes', () => {
    expect(codesOf({ local: '7', nuts: 'XX1', lau: undefined, countyCode: '' })).toEqual([
      { scheme: 'local', value: '7' },
      { scheme: 'nuts', value: 'XX1' },
    ]);
    const list = [{ scheme: 'nuts', value: 'XX1' }];
    expect(codesOf(list)).toBe(list);
    expect(codesOf(undefined)).toEqual([]);
  });

  it('upgrades only a geography of the contract before', () => {
    const file = {
      countryCode: 'XX',
      edition: 'e',
      source: 's',
      entities: [
        { id: 'XX', countryCode: 'XX', level: 'country', name: 'X', codes: { nuts: 'XX' } },
      ],
    } as unknown as GeographyArtifact;

    expect(currentGeography(file, 'current')).toBe(file);
    expect(currentGeography(file, 'previous').entities[0].codes).toEqual([
      { scheme: 'nuts', value: 'XX' },
    ]);
  });

  it('says whether the data is newer or older than the app', () => {
    expect(dataVersionMessage(new DataVersionError('a.json', 5, true))).toMatch(/newer/);
    expect(dataVersionMessage(new DataVersionError('a.json', 2, false))).toMatch(/older/);
  });
});
