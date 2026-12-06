import { RepresentationArtifact } from '../../../interfaces/representation';
import { creditLine, placeRepresentation, readDate } from './representation';

const ARTIFACT: RepresentationArtifact = {
  schemaVersion: 1,
  version: '20261204-abcdef12',
  countryCode: 'XX',
  readOn: '2026-12-04',
  legislatures: [
    {
      id: '2024',
      chamber: 'deputies',
      start: '2024',
      constituencies: [
        {
          number: 1,
          name: 'NORTH',
          placeId: 'XX1',
          members: [
            {
              name: 'Zed Z',
              partyAtElection: 'A',
              url: 'u1',
              counters: { speeches: 9 },
              group: 'G',
            },
            { name: 'Adam A', partyAtElection: 'B', partyNow: 'C', url: 'u2' },
          ],
        },
        {
          number: 2,
          name: 'ABROAD',
          members: [{ name: 'Far F', partyAtElection: 'A', url: 'u3' }],
        },
      ],
    },
    {
      id: '2020',
      chamber: 'deputies',
      start: '2020',
      end: '2024',
      constituencies: [
        {
          number: 1,
          name: 'NORTH',
          placeId: 'XX1',
          members: [{ name: 'Old O', partyAtElection: 'B', url: 'u4' }],
        },
      ],
    },
    {
      id: '2024',
      chamber: 'senate',
      start: '2024',
      constituencies: [
        {
          number: 1,
          name: 'North',
          placeId: 'XX1',
          members: [
            { name: 'Sen Z', partyAtElection: '', url: 'u5' },
            { name: 'Sen A', partyAtElection: '', url: 'u6' },
          ],
        },
      ],
    },
  ],
};

describe('placeRepresentation', () => {
  it('lists a county page’s members by name, newest legislature first', () => {
    const r = placeRepresentation(ARTIFACT, ['XX1', 'XX'], 'en')!;
    expect(r.own).toBe(true);
    expect(r.placeId).toBe('XX1');
    const deputies = r.chambers[0].legislatures;
    expect(r.chambers.map((c) => c.chamber)).toEqual(['deputies', 'senate']);
    expect(deputies.map((l) => l.legislature.id)).toEqual(['2024', '2020']);
    expect(deputies[0].members.map((m) => m.name)).toEqual(['Adam A', 'Zed Z']);
    expect(deputies[0].hasGroup).toBe(true);
    expect(deputies[0].hasCounters).toBe(true);
    expect(deputies[1].hasGroup).toBe(false);
    expect(deputies[1].hasCounters).toBe(false);
    expect(r.chambers[1].legislatures[0].members.map((m) => m.name)).toEqual(['Sen A', 'Sen Z']);
  });

  it('takes the first ancestor that is a constituency for a lower level page', () => {
    const r = placeRepresentation(ARTIFACT, ['XX1_5', 'XX1'], 'en')!;
    expect(r.own).toBe(false);
    expect(r.placeId).toBe('XX1');
  });

  it('is undefined where no id is a constituency (and never uses the placeless one)', () => {
    expect(placeRepresentation(ARTIFACT, ['XX2', 'XX'], 'en')).toBeUndefined();
  });
});

describe('creditLine', () => {
  it('names the publisher and the host without www', () => {
    const line = creditLine({
      attribution: 'x',
      sources: [
        {
          id: 's',
          name: 'n',
          publisher: 'Camera Deputaților',
          url: 'https://www.cdep.ro/ords/x',
          attribution: 'a',
          licence: { id: 'l', name: 'n', url: 'u', commercialUse: 'allowed' },
        },
      ],
      contents: [],
      disclaimer: 'd',
    });
    expect(line).toEqual({
      publisher: 'Camera Deputaților',
      host: 'cdep.ro',
      url: 'https://www.cdep.ro/ords/x',
    });
    expect(creditLine(undefined)).toBeUndefined();
    expect(
      creditLine({ attribution: 'x', sources: [], contents: [], disclaimer: 'd' }, 1),
    ).toBeUndefined();
  });
});

describe('readDate', () => {
  it('writes the day in the locale, in UTC', () => {
    expect(readDate('2026-12-04', 'en')).toBe('December 4, 2026');
    expect(readDate('not a date', 'en')).toBe('not a date');
  });
});
