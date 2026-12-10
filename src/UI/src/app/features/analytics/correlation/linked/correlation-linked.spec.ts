import { afterBox, idsInBox, linkSummary, median, presetIds } from './correlation-linked';

const POINTS = [
  { id: 'a', name: 'A', x: 1, y: 2 },
  { id: 'b', name: 'B', x: 2, y: 3 },
  { id: 'c', name: 'C', x: 3, y: 9 },
  { id: 'd', name: 'D', x: 4, y: 4 },
  { id: 'e', name: 'E', x: 5, y: 5 },
  { id: 'f', name: 'F', x: 6, y: 1 },
];
const FIT = { slope: 0.5, intercept: 2 };

describe('idsInBox', () => {
  it('takes the dots inside the box, whichever corner it was drawn from', () => {
    const dots = [
      { id: 'a', px: 10, py: 10 },
      { id: 'b', px: 50, py: 50 },
      { id: 'c', px: 90, py: 20 },
    ];
    expect(idsInBox(dots, { x0: 60, y0: 60, x1: 0, y1: 0 })).toEqual(['a', 'b']);
    expect(idsInBox(dots, { x0: 80, y0: 0, x1: 100, y1: 30 })).toEqual(['c']);
  });
});

describe('presetIds', () => {
  const trend = { fit: FIT, logX: false, logY: false };
  it('picks the places above or below the trend line', () => {
    // Expected Y: 2.5, 3, 3.5, 4, 4.5, 5.
    expect(presetIds(POINTS, 'above', trend)).toEqual(['c', 'e']);
    expect(presetIds(POINTS, 'below', trend)).toEqual(['a', 'f']);
  });

  it('picks nothing by trend without one (two sources)', () => {
    expect(presetIds(POINTS, 'above', null)).toEqual([]);
  });

  it('picks the highest fifth on an axis, ties at the edge included', () => {
    expect(presetIds(POINTS, 'topX', null)).toEqual(['f', 'e']);
    expect(presetIds(POINTS, 'topY', null)).toEqual(['c', 'e']);
    const tied = [...POINTS, { id: 'g', name: 'G', x: 5, y: 0 }];
    expect(presetIds(tied, 'topX', null).sort()).toEqual(['e', 'f', 'g']);
  });
});

describe('median', () => {
  it('takes the middle value, or the mean of the two middle ones', () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 3, 2])).toBe(2.5);
    expect(median([])).toBeNull();
  });
});

describe('linkSummary', () => {
  it('sets the picked places beside all places on both axes', () => {
    expect(linkSummary(POINTS, new Set(['c', 'e']))).toEqual({
      count: 2,
      total: 6,
      x: { selected: 4, all: 3.5 },
      y: { selected: 7, all: 3.5 },
    });
    expect(linkSummary(POINTS, new Set(['zz']))).toBeNull();
  });
});

describe('afterBox', () => {
  it('replaces the selection, or adds to it with Shift', () => {
    expect([...afterBox(new Set(['a']), ['b'], false)]).toEqual(['b']);
    expect([...afterBox(new Set(['a']), ['b', 'a'], true)].sort()).toEqual(['a', 'b']);
  });
});
