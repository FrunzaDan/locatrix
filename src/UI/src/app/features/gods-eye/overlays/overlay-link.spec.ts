import { OverlayInfo } from '../../../interfaces/catalog';
import { testOverlay } from '../../../testing/fake-data-source';
import { overlayTimeProblems } from './overlay-link';

const base = testOverlay();
const fires: OverlayInfo = {
  ...base,
  id: 'fires',
  period: '2001–2025',
  time: { property: 'date', resolution: 'year' },
};
const overlays = [base, fires];

describe('overlayTimeProblems (wave 15: no silent fallback for otime=)', () => {
  it('finds nothing in an empty link or one with covered years', () => {
    expect(overlayTimeProblems(null, overlays)).toEqual([]);
    expect(overlayTimeProblems('', overlays)).toEqual([]);
    expect(overlayTimeProblems('fires:2001,fires:2025', overlays)).toEqual([]);
  });

  it('names a year the overlay does not cover and the latest shown instead', () => {
    expect(overlayTimeProblems('fires:1850', overlays)).toEqual([
      { kind: 'year', overlay: fires, year: '1850', shown: '2025' },
    ]);
  });

  it('names parts that are not an overlay shown by year and a year', () => {
    expect(overlayTimeProblems(`nope:2020,${base.id}:2020,fires:20x0,fires`, overlays)).toEqual([
      { kind: 'part', text: 'nope:2020' },
      { kind: 'part', text: `${base.id}:2020` },
      { kind: 'part', text: 'fires:20x0' },
      { kind: 'part', text: 'fires' },
    ]);
  });
});
