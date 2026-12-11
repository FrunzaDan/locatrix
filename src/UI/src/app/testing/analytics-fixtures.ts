/**
 * Shared number fixtures of the analytics wave (2026-12-11c), the same as
 * `src/API/LocatrixApi/Locatrix.Tests/Fixtures/analytics/` (JSON): the C# step and the browser must agree on them.
 * Stand-outs: ADR-0087. Moran's I: ADR-0086. Unrounded expected values.
 */
export const STANDOUTS_FIXTURE = {
  description:
    "ADR-0087 stand-outs fixture: percentile ranks (ties averaged), least squares of rank(y) on [1, rank(size), rank(wealth)], residual SD with n-k-1 degrees of freedom, z = residual / SD. Unrounded values; the artifact rounds rank and expected to 1 decimal, z to 2, R\u00b2 to 3, SD to 2. P9's z is 1.9982: below a MinAbsZ of 2 it is not listed, though it rounds to 2.00.",
  ids: ['P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'P7', 'P8', 'P9', 'P10'],
  y: [12.0, 15.5, 9.0, 30.0, 22.0, 15.5, 8.0, 40.0, 45.0, 19.0],
  controls: {
    size: [100, 250, 80, 900, 400, 300, 60, 1200, 90, 350],
    wealth: [5.0, 7.0, 4.0, 9.5, 8.0, 6.0, 3.0, 12.0, 6.5, 4.5],
  },
  expected: {
    n: 10,
    rSquared: 0.6156402439024391,
    residualSd: 23.57677241546994,
    coefficients: [10.500000000000044, 0.04499999999999799, 0.7450000000000015],
    places: [
      {
        id: 'P1',
        rank: 22.22222222222222,
        expectedRank: 36.833333333333364,
        z: -0.6197248229585504,
      },
      {
        id: 'P2',
        rank: 38.888888888888886,
        expectedRank: 62.16666666666673,
        z: -0.9873182540670448,
      },
      {
        id: 'P3',
        rank: 11.11111111111111,
        expectedRank: 19.277777777777818,
        z: -0.3463861177753124,
      },
      {
        id: 'P4',
        rank: 77.77777777777777,
        expectedRank: 80.72222222222223,
        z: -0.12488751185096289,
      },
      {
        id: 'P5',
        rank: 66.66666666666667,
        expectedRank: 71.94444444444446,
        z: -0.22385497407248003,
      },
      {
        id: 'P6',
        rank: 38.888888888888886,
        expectedRank: 46.111111111111114,
        z: -0.30632785925707773,
      },
      {
        id: 'P7',
        rank: 0.0,
        expectedRank: 10.500000000000044,
        z: -0.4453535799968299,
      },
      {
        id: 'P8',
        rank: 88.88888888888889,
        expectedRank: 89.5,
        z: -0.025920049629445153,
      },
      {
        id: 'P9',
        rank: 100.0,
        expectedRank: 52.88888888888898,
        z: 1.998200189615394,
      },
      {
        id: 'P10',
        rank: 55.55555555555556,
        expectedRank: 30.0555555555555,
        z: 1.081572979992299,
      },
    ],
  },
} as const;

export const MORANS_FIXTURE = {
  description:
    "ADR-0086 global Moran's I fixture: places with a value and at least one neighbour with a value are counted (H is an island, E has no value, so both are left out); z = value - mean of the counted places; weights row-standardised over neighbours with a value; I = (N/S0) sum w_ij z_i z_j / sum z_i^2; E[I] = -1/(N-1); Var under normality (Cliff and Ord): (N^2 S1 - N S2 + 3 S0^2)/((N^2-1) S0^2) - E[I]^2; two-sided normal p. Local I_i = (z_i / m2) * sum_j w_ij z_j with m2 = sum z^2 / N (Anselin 1995); the local pseudo p-values come from the browser's seeded permutations and are not fixed here.",
  ids: ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'],
  neighbours: {
    A: ['B', 'C'],
    B: ['A', 'C', 'D'],
    C: ['A', 'B', 'D', 'E'],
    D: ['B', 'C', 'F'],
    E: ['C', 'F'],
    F: ['D', 'E', 'G'],
    G: ['F'],
    H: [],
  },
  values: {
    A: 10,
    B: 12,
    C: 11,
    D: 20,
    E: null,
    F: 25,
    G: 27,
    H: 5,
  },
  expected: {
    counted: ['A', 'B', 'C', 'D', 'F', 'G'],
    n: 6,
    moransI: 0.7152161042036709,
    expectedI: -0.2,
    variance: 0.09068783068783068,
    zScore: 3.0391290838874854,
    pValue: 0.0023726316890653187,
    spatialLag: {
      A: -6.0,
      B: -3.833333333333333,
      C: -3.5,
      D: -1.4999999999999998,
      F: 6.0,
      G: 7.5,
    },
    localI: {
      A: 0.9591474245115452,
      B: 0.44937833037300173,
      C: 0.4849023090586146,
      D: -0.07992895204262877,
      F: 0.9591474245115452,
      G: 1.5186500888099468,
    },
  },
} as const;
