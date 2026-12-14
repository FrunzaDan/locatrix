import { TimetableStopsArtifact } from '../../../interfaces/timetable-stops';
import { offersDepartures, railStationsIn } from './timetable-stops';

const INDEX: TimetableStopsArtifact = {
  schemaVersion: 4,
  version: '20261214-0123abcd',
  countryCode: 'XX',
  levels: [
    {
      level: 'lau',
      places: [
        { id: 'XX_1', rail: 2, transit: 0 },
        { id: 'XX_2', rail: 0, transit: 14 },
      ],
    },
    { level: 'nuts3', places: [{ id: 'XX1', rail: 2, transit: 14 }] },
    { level: 'nuts2', places: [{ id: 'XX01', rail: 2, transit: 14 }] },
  ],
  credits: { attribution: '', sources: [], contents: [], disclaimer: '' },
};

describe('timetable stops', () => {
  it('counts the rail stations where they are placed, in the place and the places inside it', () => {
    expect(railStationsIn(INDEX, new Set(['XX_1']))).toBe(2);
    expect(railStationsIn(INDEX, new Set(['XX1', 'XX_1', 'XX_2']))).toBe(2);
    expect(railStationsIn(INDEX, new Set(['XX_9']))).toBe(0);
    // A county's own total is not read: only the stations the list can find through its places.
    expect(railStationsIn(INDEX, new Set(['XX1']))).toBe(0);
  });

  it('offers departures only where the list can find a rail station', () => {
    expect(offersDepartures(INDEX, new Set(['XX_1']))).toBe(true);
    // A county with its places.
    expect(offersDepartures(INDEX, new Set(['XX1', 'XX_1', 'XX_2']))).toBe(true);
    // City transit stops only: no train leaves from there.
    expect(offersDepartures(INDEX, new Set(['XX_2']))).toBe(false);
    expect(offersDepartures(INDEX, new Set(['XX_3']))).toBe(false);
  });

  it('offers a region the button when a county inside it (memberOf) has a station', () => {
    // The region's places are the region, its counties and their places.
    expect(offersDepartures(INDEX, new Set(['XX01', 'XX1', 'XX_1', 'XX_2']))).toBe(true);
  });

  it('gives a region whose places hold no rail station no button', () => {
    expect(offersDepartures(INDEX, new Set(['XX01', 'XX2', 'XX_2']))).toBe(false);
  });

  it('waits while the index loads and keeps the button for every place without one', () => {
    expect(offersDepartures('loading', new Set(['XX_1']))).toBe(false);
    expect(offersDepartures('unavailable', new Set(['XX_3']))).toBe(true);
  });
});
