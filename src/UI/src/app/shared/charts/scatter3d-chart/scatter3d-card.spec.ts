import { cardOf3d, CardAxis, extentsOf3d } from './scatter3d-card';

const axis = (label: string, log = false): CardAxis => ({
  label,
  format: (v) => `${v}u`,
  log,
});
const axes = [axis('A'), axis('B'), axis('C', true)] as const;

describe('cardOf3d', () => {
  const dots = [{ values: [0, 0, 1] as const }, { values: [10, 100, 1000] as const }];
  const extents = extentsOf3d(dots);

  it('lists the three values, then details and the note', () => {
    const card = cardOf3d(
      { name: 'X', parent: 'P', values: [5, 50, 10], details: ['d'], note: 'n' },
      axes,
      extents,
    );
    expect(card.title).toBe('X');
    expect(card.subtitle).toBe('P');
    expect(card.lines).toEqual(['A: 5u', 'B: 50u', 'C: 10u', 'd', 'n']);
  });

  it('does not say the parent twice when the name carries it', () => {
    const card = cardOf3d({ name: 'X, P', parent: 'P', values: [5, 50, 10] }, axes, extents);
    expect([card.title, card.subtitle]).toEqual(['X', 'P']);
  });

  it('has one position bar per axis, log10 on a log axis', () => {
    const card = cardOf3d({ name: 'X', parent: null, values: [5, 50, 10] }, axes, extents);
    const shares = card.positions!.map((p) => p.share);
    expect(shares[0]).toBeCloseTo(0.5);
    expect(shares[1]).toBeCloseTo(0.5);
    expect(shares[2]).toBeCloseTo(1 / 3);
    expect(card.positions![0].low).toBe('0u');
    expect(card.positions![0].high).toBe('10u');
  });

  it('has no bars without extents (sensitive data or one dot)', () => {
    expect(cardOf3d({ name: 'X', parent: null, values: [1, 1, 1] }, axes, null).positions).toEqual(
      [],
    );
    expect(extentsOf3d([dots[0]])).toBeNull();
  });
});
