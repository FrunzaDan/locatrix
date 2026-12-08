import { SearchIndexArtifact } from '../interfaces/search-index';

/**
 * The search index of the fictional country of `FakeDataSource` (ADR-0075): the weather stations of
 * `TEST_OVERLAY_FEATURES` (Hilltop s1, Valley s2) under `xx-stations`, three earthquakes under `xx-quakes` (whose names
 * rank by prefix, word and contained text for "val") and a layer the catalog no longer lists. Served at
 * `search/XX/features.json` when the test catalog names it.
 */
export const TEST_SEARCH_INDEX: SearchIndexArtifact = {
  schemaVersion: 4,
  version: '20261207-00000000',
  countryCode: 'XX',
  layers: [
    {
      overlayId: 'xx-stations',
      overlayVersion: '20260101-abcdef12',
      features: [
        { id: 's1', name: 'Hilltop', position: [0.2, 0.8] },
        { id: 's2', name: 'Valley', position: [0.6, 0.3], place: 'XX2' },
      ],
    },
    {
      overlayId: 'xx-quakes',
      overlayVersion: '20260101-abcdef12',
      features: [
        { id: 'q1', name: 'M 4.1 - Intervale', position: [0.4, 0.4] },
        { id: 'q2', name: 'M 4.4 - Vâlcele', position: [0.5, 0.6], place: 'XX1' },
        { id: 'q3', name: 'Valea Mare', position: [0.7, 0.2] },
      ],
    },
    {
      overlayId: 'xx-gone',
      overlayVersion: '20250101-abcdef12',
      features: [{ id: 'g1', name: 'Valley of the gone layer', position: [0.5, 0.5] }],
    },
  ],
};
