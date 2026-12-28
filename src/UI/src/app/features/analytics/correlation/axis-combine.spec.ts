import { IndicatorDefinition } from '../../../interfaces/catalog';
import {
  combinedAxisLabel,
  combinedDecimals,
  combinedFormulaText,
  combinedIndicator,
  combinedName,
  combinedUnit,
  combineExclusionText,
  combineValue,
  combineValues,
  nearestPeriod,
  opsFor,
  parseAxisOp,
  RATIO_UNIT,
  strictestSensitivity,
} from './axis-combine';

const voters: IndicatorDefinition = {
  id: 'voters',
  name: 'Voters',
  unit: 'persons',
  aggregation: 'sum',
  decimals: 0,
  derivedLevels: [],
};
const residents: IndicatorDefinition = { ...voters, id: 'residents', name: 'Residents' };
const lei: IndicatorDefinition = {
  ...voters,
  id: 'paid',
  name: 'Paid',
  unit: 'lei',
  moneyBasis: 'paid',
};

describe('axis-combine (ADR-0092)', () => {
  it('computes a difference, a ratio and a share; B = 0 gives no ratio or share', () => {
    expect(combineValue('minus', 7, 3)).toBe(4);
    expect(combineValue('over', 7, 2)).toBe(3.5);
    expect(combineValue('share', 1, 4)).toBe(25);
    expect(combineValue('over', 7, 0)).toBeNull();
    expect(combineValue('share', 7, 0)).toBeNull();
    expect(combineValue('minus', 7, 0)).toBe(7);
    expect(combineValue('over', Number.NaN, 2)).toBeNull();
  });

  it('combines place by place and counts the places left out, skipping coverage gaps', () => {
    const a = new Map([
      ['p1', 10],
      ['p2', 20],
      ['p3', 30],
      ['gap', 1],
    ]);
    const b = new Map([
      ['p1', 5],
      ['p2', 0],
      ['p4', 8],
      ['gap', 1],
    ]);
    const r = combineValues('over', a, b, new Set(['gap']));
    expect([...r.values]).toEqual([['p1', 2]]);
    expect([r.missing, r.zeroBase]).toEqual([2, 1]);
    expect(combineValues('minus', a, b).values.get('p2')).toBe(20);
  });

  it('reads an operation only as minus, over or share; offers minus only for one unit', () => {
    expect(parseAxisOp('share')).toBe('share');
    expect(parseAxisOp('times')).toBeNull();
    expect(parseAxisOp(undefined)).toBeNull();
    expect(opsFor(voters, residents)).toEqual(['minus', 'over', 'share']);
    expect(opsFor(voters, lei)).toEqual(['over', 'share']);
  });

  it('names the axis by its formula, with its unit and decimals', () => {
    expect(combinedName('minus', 'A', 'B')).toBe('A − B');
    expect(combinedName('over', 'A', 'B')).toBe('A ÷ B');
    expect(combinedName('share', 'A', 'B')).toBe('A as % of B');
    expect([
      combinedUnit('minus', 'lei'),
      combinedUnit('over', 'lei'),
      combinedUnit('share', 'lei'),
    ]).toEqual(['lei', RATIO_UNIT, 'percent']);
    // A difference of two percentages is in percentage points.
    expect(['%', 'percent', '% of area'].map((u) => combinedUnit('minus', u))).toEqual([
      'pp',
      'pp',
      'pp of area',
    ]);
    expect(combinedDecimals('minus', 2, [1000])).toBe(2);
    expect(combinedDecimals('share', 0, [12])).toBe(1);
    expect(combinedDecimals('over', 0, [5000, 4800, 5100])).toBe(0);
    expect(combinedDecimals('over', 0, [1.04, 0.98, 1.2])).toBe(2);
    expect(combinedDecimals('over', 0, [0.002, 0.003])).toBe(3);
    const parts = {
      op: 'over' as const,
      a: voters,
      b: residents,
      aPeriod: '2024',
      bPeriod: '2021',
    };
    expect(combinedAxisLabel(parts, (p) => p)).toBe('Voters (2024) ÷ Residents (2021)');
    expect(combinedAxisLabel({ ...parts, bPeriod: '2024' }, (p) => p)).toBe(
      'Voters ÷ Residents (2024)',
    );
    expect(combinedFormulaText({ ...parts, op: 'share' }, (p) => p)).toBe(
      'Computed in the browser from published values: Voters (2024) ÷ Residents (2021) × 100, for each place.',
    );
  });

  it('makes an indicator of the computed axis: most restrictive sensitivity, no direction, A’s money basis', () => {
    expect(strictestSensitivity('civic', 'justice')).toBe('justice');
    expect(strictestSensitivity(undefined, 'identity')).toBe('identity');
    expect(strictestSensitivity(undefined, undefined)).toBeUndefined();
    const parts = {
      op: 'over' as const,
      a: { ...lei, direction: 'higher-is-better' as const },
      b: { ...residents, sensitivity: 'identity' as const },
      aPeriod: '2024',
      bPeriod: '2024',
    };
    const i = combinedIndicator(parts, [], 'formula');
    expect(i.name).toBe('Paid ÷ Residents');
    expect(i.sensitivity).toBe('identity');
    expect(i.direction).toBeUndefined();
    expect(i.moneyBasis).toBe('paid');
    expect(i.aggregation).toBe('none');
    expect(i.formula).toBe('formula');
    expect(i.id).not.toBe(lei.id);
    expect(combinedIndicator({ ...parts, op: 'share' }, [], 'f').moneyBasis).toBeUndefined();
  });

  it('says the places left out', () => {
    expect(combineExclusionText(0, 0)).toBeNull();
    expect(combineExclusionText(1, 0)).toBe('Left out: 1 place with only one of the two values.');
    expect(combineExclusionText(3, 0)).toBe('Left out: 3 places with only one of the two values.');
    expect(combineExclusionText(0, 2)).toBe('Left out: 2 places where B is 0.');
    expect(combineExclusionText(3, 2)).toBe(
      'Left out: 3 places with only one of the two values, 2 places where B is 0.',
    );
  });

  it('sets B’s nearest period against A’s', () => {
    expect(nearestPeriod(['2011', '2021'], '2021')).toBe('2021');
    expect(nearestPeriod(['2011', '2021'], '2024')).toBe('2021');
    expect(nearestPeriod(['2011', '2021'], '2016')).toBe('2011');
    expect(nearestPeriod(['2024-Q1', '2024-Q4'], '2024-11')).toBe('2024-Q4');
    expect(nearestPeriod([], '2024')).toBeNull();
    expect(nearestPeriod(['2020', '2022'], undefined)).toBe('2022');
  });
});
