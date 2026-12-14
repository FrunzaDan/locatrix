import fixture from '../../../../../API/LocatrixApi/Locatrix.Tests/Fixtures/analytics/gaps-fixture.json';
import { fifths, PeriodSummary, spreadOf, summarise } from './inequality';

/**
 * The Gaps measures of one period against the fixture the pipeline's tests read too
 * (`Locatrix.Tests/Fixtures/analytics/gaps-fixture.json`, wave F3): `summarise` here and `GapsMeasures.Summarise` in C#
 * give the same numbers, so the file the pipeline publishes and the browser's own computation cannot drift.
 */

interface FixtureFifth {
  readonly count: number;
  readonly mean: number;
  readonly median: number;
  readonly ids: readonly string[];
}

interface FixtureCase {
  readonly name: string;
  readonly values: readonly (readonly [string, number])[];
  readonly expected: Omit<PeriodSummary, 'period' | 'bottom' | 'top'> & {
    readonly bottom?: FixtureFifth;
    readonly top?: FixtureFifth;
  };
}

const CASES = (fixture as unknown as { readonly cases: readonly FixtureCase[] }).cases;

function close(got: number | undefined, expected: number | undefined): void {
  expect(got === undefined).toBe(expected === undefined);
  if (got !== undefined && expected !== undefined) {
    expect(Math.abs(got - expected)).toBeLessThanOrEqual(1e-12 * Math.max(1, Math.abs(expected)));
  }
}

describe('Gaps measures fixture (shared with the pipeline)', () => {
  it('has the cases', () => {
    expect(CASES.length).toBeGreaterThanOrEqual(8);
  });

  for (const c of CASES) {
    it(`summarises: ${c.name}`, () => {
      const values = new Map(c.values.map(([id, v]) => [id, v] as [string, number]));
      const got = summarise('2024', values);
      const e = c.expected;
      expect(got.period).toBe('2024');
      expect(got.n).toBe(e.n);
      close(got.mean, e.mean);
      close(got.sd, e.sd);
      close(got.gini, e.gini);
      expect(got.negatives).toBe(e.negatives);
      for (const side of ['bottom', 'top'] as const) {
        const want = e[side];
        const have = got[side];
        expect(have === undefined).toBe(want === undefined);
        if (want && have) {
          expect(have.count).toBe(want.count);
          close(have.mean, want.mean);
          close(have.median, want.median);
          expect(fifths(values)![side].ids).toEqual(want.ids);
        }
      }
    });
  }

  it('gives the same spread from the summary as from the values, for every basis', () => {
    for (const c of CASES) {
      const values = new Map(c.values.map(([id, v]) => [id, v] as [string, number]));
      // The file's JSON round trip: absent members stay absent.
      const fromFile = JSON.parse(JSON.stringify(summarise('2024', values))) as PeriodSummary;
      for (const basis of ['rate', 'total', null] as const) {
        const a = spreadOf(fromFile, basis);
        const b = spreadOf(summarise('2024', values), basis);
        expect(a).toEqual(b);
      }
    }
  });

  it('leaves the ratio measures out without a ratio basis or with a value below 0', () => {
    const [ten, , negative] = CASES;
    const summary = summarise(
      '2024',
      new Map(ten.values.map(([id, v]) => [id, v] as [string, number])),
    );
    const rate = spreadOf(summary, 'rate');
    expect(rate.cv).toBeCloseTo(summary.sd! / summary.mean!, 12);
    expect(rate.ratio).toBeCloseTo(summary.top!.mean / summary.bottom!.mean, 12);
    expect(rate.gini).toBe(summary.gini);
    const none = spreadOf(summary, null);
    expect([none.cv, none.gini, none.ratio]).toEqual([null, null, null]);
    expect(none.gap).toBeCloseTo(summary.top!.mean - summary.bottom!.mean, 12);
    const below = spreadOf(
      summarise('2024', new Map(negative.values.map(([id, v]) => [id, v] as [string, number]))),
      'rate',
    );
    expect([below.cv, below.gini, below.ratio, below.negatives]).toEqual([null, null, null, 1]);
    expect(below.gap).not.toBeNull();
  });
});
