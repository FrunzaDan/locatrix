import fixture from '../../../../../../API/LocatrixApi/Locatrix.Tests/Fixtures/analytics/gaps-weighted-fixture.json';
import { periodWeighting } from './gaps-weights';

/**
 * The weighted Gaps measures of one period against the fixture the pipeline's tests read too
 * (`Locatrix.Tests/Fixtures/analytics/gaps-weighted-fixture.json`): `periodWeighting` here and `GapsWeights.Measures` in
 * C# give the same numbers, so the weighted measures the pipeline publishes and the browser's own cannot drift.
 */

interface FixtureCase {
  readonly name: string;
  readonly values: readonly (readonly [string, number, number | null])[];
  readonly expected: {
    readonly n: number;
    readonly withoutWeight: number;
    readonly mean: number | null;
    readonly cv: number | null;
    readonly gini: number | null;
  };
}

const CASES = (fixture as unknown as { readonly cases: readonly FixtureCase[] }).cases;

function close(got: number | null, expected: number | null): void {
  expect(got === null).toBe(expected === null);
  if (got !== null && expected !== null) {
    expect(Math.abs(got - expected)).toBeLessThanOrEqual(1e-12 * Math.max(1, Math.abs(expected)));
  }
}

describe('weighted Gaps measures against the shared fixture', () => {
  it.each(CASES.map((c) => [c.name, c] as const))('%s', (_, c) => {
    const values = new Map(c.values.map(([id, v]) => [id, v]));
    const weights = new Map(
      c.values.filter(([, , w]) => w !== null).map(([id, , w]) => [id, w as number]),
    );

    const got = periodWeighting('2024', values, weights, 'rate');

    expect(got.n).toBe(c.expected.n);
    expect(got.withoutWeight).toBe(c.expected.withoutWeight);
    close(got.mean, c.expected.mean);
    close(got.cv, c.expected.cv);
    close(got.gini, c.expected.gini);
  });
});
