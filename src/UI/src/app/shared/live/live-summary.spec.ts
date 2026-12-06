import { USGS_FEED_SAMPLE } from '../../testing/live-feed-sample';
import { parseUsgsFeed } from './usgs-earthquakes.adapter';
import { distanceKm, distanceToBoxKm, eventsNear } from './live-near';
import {
  ageText,
  stateText,
  unknownKindText,
  updatedText,
  windowLabel,
  windowText,
} from './live-summary';
import { clockText } from './live-summary';

const EVENTS = parseUsgsFeed(USGS_FEED_SAMPLE)!.events;

describe('live-summary', () => {
  it('says ages in seconds, minutes, hours and days', () => {
    expect(ageText(45_400)).toBe('45 s ago');
    expect(ageText(-3)).toBe('0 s ago');
    expect(ageText(3 * 60_000 + 59_000)).toBe('3 min ago');
    expect(ageText(2 * 3_600_000)).toBe('2 h ago');
    expect(ageText(3 * 86_400_000)).toBe('3 d ago');
  });

  it('writes the chip line with the clock time and the age', () => {
    const t = 1796428816000;
    expect(updatedText(t, t + 12_000)).toBe(`updated ${clockText(t)} (12 s ago)`);
  });

  it('names the windows and their buttons, and an unknown window by its id', () => {
    expect(windowText('day')).toBe('the last 24 hours');
    expect(windowText('month')).toBe('month');
    expect(['hour', 'day', 'week', 'x'].map(windowLabel)).toEqual(['1 h', '24 h', '7 d', 'x']);
  });

  it('says each state and pause in one sentence', () => {
    expect(stateText('Quakes', 'live', null)).toBe('Quakes is live.');
    expect(stateText('Quakes', 'failed', null)).toBe(
      'Quakes could not be loaded. Locatrix will try again.',
    );
    expect(stateText('Quakes', 'live', 'idle')).toContain('Live paused');
    expect(stateText('Quakes', 'stale', 'history')).toContain('Choose Now');
  });

  it('says a layer of a kind this build cannot read is not shown', () => {
    expect(unknownKindText('Quakes', 'lines')).toBe(
      'Quakes is not shown: this version of Locatrix cannot read its feed (kind "lines").',
    );
  });
});

describe('live-near', () => {
  it('measures great-circle distances', () => {
    // One degree of latitude is about 111.2 km.
    expect(distanceKm(45, 26, 46, 26)).toBeCloseTo(111.2, 0);
    expect(distanceKm(45, 26, 45, 26)).toBe(0);
  });

  it('is 0 inside a box and the distance to its nearest edge outside', () => {
    expect(distanceToBoxKm(45.5, 26.5, [26, 45, 27, 46])).toBe(0);
    expect(distanceToBoxKm(47, 26.5, [26, 45, 27, 46])).toBeCloseTo(111.2, 0);
  });

  it('keeps the events within 100 km of the place, newest first', () => {
    // A box around Vrancea's epicentre: both Romanian events are within 100 km, the Alaskan ones are not.
    const near = eventsNear(EVENTS, [26.5, 45.6, 26.9, 45.9]);
    expect(near.map((n) => n.event.id)).toEqual(['usp0002xpm', 'usp0000mtc']);
    expect(near[1].km).toBe(0);
    expect(eventsNear(EVENTS, [26.5, 45.6, 26.9, 45.9], 10).map((n) => n.event.id)).toEqual([
      'usp0000mtc',
    ]);
  });
});
