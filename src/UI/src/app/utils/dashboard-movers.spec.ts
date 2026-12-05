import { biggestMovers, gapPlaces, moverPeriods, moverWord, showsMovers } from './dashboard-movers';

const from = new Map([
  ['A', 100],
  ['B', 200],
  ['C', 50],
  ['D', 0],
  ['E', 10],
  ['G', 10],
]);
const to = new Map([
  ['A', 110],
  ['B', 150],
  ['C', 100],
  ['D', 5],
  ['F', 7],
  ['G', 10],
]);

describe('biggestMovers', () => {
  const movers = biggestMovers(from, to, new Set(), 2);

  it('orders risers and fallers by % change', () => {
    expect(movers.up.map((m) => m.geoId)).toEqual(['C', 'A']);
    expect(movers.up[0].change).toBeCloseTo(100);
    expect(movers.down.map((m) => m.geoId)).toEqual(['B']);
    expect(movers.down[0].change).toBeCloseTo(-25);
  });

  it('keeps the published values a change was computed from', () => {
    expect(movers.down[0]).toMatchObject({ from: 200, to: 150 });
  });

  it('counts places left out: one period only, and a base of 0 or below', () => {
    expect(movers.missing).toBe(2);
    expect(movers.nonPositiveBase).toBe(1);
    expect(movers.compared).toBe(4);
  });

  it('leaves no change out of both lists, and skips coverage gaps without counting them', () => {
    const skipped = biggestMovers(from, to, new Set(['C', 'E']), 5);
    expect(skipped.up.map((m) => m.geoId)).toEqual(['A']);
    expect(skipped.missing).toBe(1);
    expect([...skipped.up, ...skipped.down].some((m) => m.geoId === 'G')).toBe(false);
  });
});

describe('gapPlaces', () => {
  it('lists the places flagged as a coverage gap at either period', () => {
    const flags: Record<string, string> = { 'A/2023': 'z', 'B/2024': 'z', 'C/2024': 'p' };
    const gaps = gapPlaces(
      ['A', 'B', 'C'],
      ['2023', '2024'],
      (g, p) => flags[`${g}/${p}`],
      new Set(['z']),
    );
    expect([...gaps].sort()).toEqual(['A', 'B']);
  });

  it('is empty when the dataset has no gap codes', () => {
    expect(gapPlaces(['A'], ['2024'], () => 'z', new Set()).size).toBe(0);
  });
});

describe('moverWord', () => {
  it('says better or worse only with a direction', () => {
    expect(moverWord(5, 'higher-is-better')).toBe('better');
    expect(moverWord(5, 'lower-is-better')).toBe('worse');
    expect(moverWord(-5, 'lower-is-better')).toBe('better');
    expect(moverWord(-5, 'higher-is-better')).toBe('worse');
  });

  it('says up or down without one, and same for no change', () => {
    expect(moverWord(5, undefined)).toBe('up');
    expect(moverWord(-5, undefined)).toBe('down');
    expect(moverWord(0, 'higher-is-better')).toBe('same');
  });
});

describe('moverPeriods', () => {
  it('compares the latest annual period with the one before', () => {
    expect(moverPeriods(['2022', '2023', '2024'])).toEqual({ from: '2023', to: '2024' });
    expect(moverPeriods(['2023-2024', '2024-2025'])).toEqual({
      from: '2023-2024',
      to: '2024-2025',
    });
  });

  it('compares a month or a quarter with the same one a year earlier when listed', () => {
    const months = ['2025-05', '2025-06', '2025-07', '2026-05', '2026-06'];
    expect(moverPeriods(months)).toEqual({ from: '2025-06', to: '2026-06' });
    expect(moverPeriods(['2025-Q2', '2025-Q3', '2026-Q1', '2026-Q2'])).toEqual({
      from: '2025-Q2',
      to: '2026-Q2',
    });
    // no year earlier listed: the period before
    expect(moverPeriods(['2026-05', '2026-06'])).toEqual({ from: '2026-05', to: '2026-06' });
  });

  it('needs two periods', () => {
    expect(moverPeriods(['2024'])).toBeNull();
    expect(moverPeriods([])).toBeNull();
  });
});

describe('showsMovers', () => {
  it('shows observed indicators only, never a modelled one (ADR-0041)', () => {
    expect(showsMovers({})).toBe(true);
    expect(showsMovers({ kind: 'observed' })).toBe(true);
    expect(showsMovers({ kind: 'modelled', scenario: 'RCP4.5' })).toBe(false);
  });

  it('never lists sensitive or categorical indicators as movers or KPIs (ADR-0048)', () => {
    expect(showsMovers({ sensitivity: 'identity' })).toBe(false);
    expect(showsMovers({ sensitivity: 'justice' })).toBe(false);
    expect(showsMovers({ categories: [{ code: 1, label: 'PSD' }] })).toBe(false);
    expect(showsMovers({ moneyBasis: 'paid' })).toBe(true);
  });
});
