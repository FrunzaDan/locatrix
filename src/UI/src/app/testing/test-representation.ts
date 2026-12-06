import { RepresentationArtifact } from '../interfaces/representation';

/** `representation/XX.json` of the fictional country of `FakeDataSource`: deputies of North (XX1) in two legislatures and its senators. */
export const TEST_REPRESENTATION: RepresentationArtifact = {
  schemaVersion: 4,
  version: '20260101-00000000',
  countryCode: 'XX',
  readOn: '2026-01-01',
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
              name: 'Zeta Zoe',
              partyAtElection: 'AAA',
              partyNow: 'BBB',
              group: 'Group B',
              url: 'https://chamber.example/m/2',
              counters: { speeches: 12, billsInitiated: 5, billsPromulgated: 1, questions: 3 },
            },
            {
              name: 'Alpha Al',
              partyAtElection: 'AAA',
              group: 'Group A',
              url: 'https://chamber.example/m/1',
              counters: {
                speeches: 40,
                billsInitiated: 2,
                billsPromulgated: 0,
                questions: 0,
                motions: 1,
              },
            },
          ],
        },
        {
          number: 2,
          name: 'ABROAD',
          members: [
            { name: 'Far Away', partyAtElection: 'CCC', url: 'https://chamber.example/m/3' },
          ],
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
          members: [
            { name: 'Old Member', partyAtElection: 'CCC', url: 'https://chamber.example/m/4' },
          ],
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
            {
              name: 'Senator Sam',
              partyAtElection: '',
              partyNow: 'DDD',
              group: 'Senate Group',
              url: 'https://senate.example/s/1',
            },
            { name: 'Abel Ana', partyAtElection: '', url: 'https://senate.example/s/2' },
          ],
        },
      ],
    },
  ],
  credits: {
    attribution: 'Source: Chamber of Deputies, chamber.example',
    sources: [
      {
        id: 'chamber',
        name: 'Chamber',
        publisher: 'Chamber of Deputies',
        url: 'https://www.chamber.example/members',
        attribution: 'Source: Chamber of Deputies, chamber.example',
        licence: {
          id: 'notice',
          name: 'Legal notice',
          url: 'https://chamber.example/notice',
          commercialUse: 'allowed',
        },
      },
      {
        id: 'senate',
        name: 'Senate',
        publisher: 'Senate',
        url: 'https://www.senate.example/senators',
        attribution: 'Source: Senate, senate.example',
        licence: {
          id: 'notice',
          name: 'Legal notice',
          url: 'https://senate.example/notice',
          commercialUse: 'allowed',
        },
      },
    ],
    contents: [],
    disclaimer: 'Not official.',
  },
};
