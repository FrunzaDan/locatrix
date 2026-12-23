import { TimetableArtifact, TimetableTracks } from '../interfaces/timetable';

/**
 * `timetables/XX.json` of the fictional country of `FakeDataSource`: Alpha (in North, XX1) and Beta (in South, XX2)
 * with positions, Gamma without one. R 100 runs every day 01:00 Alpha → 02:00 Beta (02:01) → 02:30 Gamma; IR 200
 * runs on Mondays 23:50 Alpha → 00:20 Beta the next day.
 */
export const TEST_TIMETABLE: TimetableArtifact = {
  schemaVersion: 5,
  version: '20261205-00000000',
  countryCode: 'XX',
  period: '2026-2027',
  validFrom: '2026-12-13',
  validTo: '2027-12-11',
  timeZone: 'Europe/Bucharest',
  operators: [
    { name: 'Rail One', sourceId: 'src', url: 'https://example.org/one.xml', trains: 1 },
    { name: 'Rail Two', sourceId: 'src', url: 'https://example.org/two.xml', trains: 1 },
  ],
  stations: [
    { code: '1', name: 'Alpha', placeId: 'XX1', longitude: 0.2, latitude: 0.2 },
    {
      code: '2',
      name: 'Beta',
      placeId: 'XX2',
      longitude: 0.6,
      latitude: 0.6,
      positionSuspect: true,
    },
    { code: '3', name: 'Gamma' },
  ],
  trains: [
    {
      operator: 'Rail One',
      number: '100',
      category: 'R',
      calendars: [{ from: '2026-12-13', to: '2027-12-11', days: 127 }],
      stops: [
        { station: '1', departure: 3600 },
        { station: '2', arrival: 7200, departure: 7260 },
        { station: '3', arrival: 9000 },
      ],
    },
    {
      operator: 'Rail Two',
      number: '200',
      category: 'IR',
      calendars: [{ from: '2026-12-13', to: '2027-12-11', days: 1 }],
      stops: [
        { station: '1', departure: 85800 },
        { station: '2', arrival: 87600 },
      ],
    },
  ],
};

/**
 * `timetables/XX.tracks.json`: Alpha to Beta east and then north, starting a little east of Alpha's own position; none
 * from Beta to Gamma.
 */
export const TEST_TRACKS: TimetableTracks = {
  schemaVersion: 5,
  version: '20261205-11111111',
  countryCode: 'XX',
  timetable: TEST_TIMETABLE.version,
  legs: [
    {
      from: '1',
      to: '2',
      metres: 90000,
      line: [
        [0.201, 0.2],
        [0.6, 0.2],
        [0.6, 0.599],
      ],
    },
  ],
  credits: {
    attribution: '© Track mappers',
    licence: { id: 'ODbL-1.0', name: 'Open Database License 1.0', url: 'https://example.org/odbl' },
    sources: [
      {
        id: 'rails',
        name: 'Track map',
        publisher: 'Track mappers',
        url: 'https://example.org/rails',
        attribution: '© Track mappers',
        licence: {
          id: 'ODbL-1.0',
          name: 'Open Database License 1.0',
          url: 'https://example.org/odbl',
          commercialUse: 'allowed',
        },
      },
    ],
    contents: [],
    disclaimer: '',
  },
};
