import { ReadingPoint, readCorrelation } from './correlation-reading';
import {
  RESIDUAL_BANDS,
  residualRows,
  residualScale,
  residualsFromTrend,
} from './correlation-residuals';
import { ABOVE_SAME, aboveArm, RATING_SAME, ratingArm } from '../../../core/theme/palette';
import { linearFit } from '../../../shared/analytics/stats';

function points(pairs: readonly (readonly [number, number])[]): ReadingPoint[] {
  return pairs.map(([x, y], i) => ({
    id: `P${i}`,
    name: `Place ${String.fromCharCode(74 - i)}`,
    x,
    y,
  }));
}

describe('residualsFromTrend', () => {
  // The line y = x: residuals are y − x.
  const fit = { slope: 1, intercept: 0 };

  it('gives each place its expected Y, its difference and its distance in SD of all distances', () => {
    const ps = points([
      [1, 3], // +2
      [2, 2], // 0
      [3, 1], // −2
      [4, 4], // 0
    ]);
    const r = residualsFromTrend(ps, fit)!;
    // Population SD of [2, 0, −2, 0] = √2.
    expect(r.spread).toBeCloseTo(Math.SQRT2, 12);
    expect(r.ratio).toBe(false);
    expect(r.places.map((p) => p.expected)).toEqual([1, 2, 3, 4]);
    expect(r.places.map((p) => p.difference)).toEqual([2, 0, -2, 0]);
    expect(r.places[0].sd).toBeCloseTo(Math.SQRT2, 12);
    expect(r.places[2].sd).toBeCloseTo(-Math.SQRT2, 12);
  });

  it('is null for fewer than three places or when every place is on the line', () => {
    expect(
      residualsFromTrend(
        points([
          [1, 1],
          [2, 3],
        ]),
        fit,
      ),
    ).toBeNull();
    expect(
      residualsFromTrend(
        points([
          [1, 1],
          [2, 2],
          [3, 3],
        ]),
        fit,
      ),
    ).toBeNull();
  });

  it('works in log10 on a log axis, as the chart and the reading do, and gives Y over expected on a log Y', () => {
    // Plotted: log10 x and log10 y; the fit is on those.
    const ps = points([
      [10, 100],
      [100, 2000],
      [1000, 5000],
      [10000, 200000],
    ]);
    const lx = ps.map((p) => Math.log10(p.x));
    const ly = ps.map((p) => Math.log10(p.y));
    const fit = linearFit(lx, ly)!;
    const r = residualsFromTrend(ps, fit, { logX: true, logY: true })!;
    expect(r.ratio).toBe(true);
    ps.forEach((p, i) => {
      const trend = fit.intercept + fit.slope * lx[i];
      expect(r.places[i].expected).toBeCloseTo(10 ** trend, 6);
      expect(r.places[i].difference).toBeCloseTo(p.y / 10 ** trend - 1, 10);
    });
    // The same distances the reading standardises: its ≥ 2 SD outliers have |sd| ≥ 2 here too.
    const reading = readCorrelation(
      ps.map((p, i) => ({ ...p, x: lx[i], y: ly[i] })),
      { logX: true, logY: true },
    )!;
    for (const o of [...reading.above, ...reading.below]) {
      expect(r.places.find((p) => p.id === o.id)!.sd).toBeCloseTo(o.residual, 10);
    }
  });
});

describe('residualScale', () => {
  // Distances −2.5, −1.5, −0.75, −0.25, 0.25, 0.75, 1.5, 2.5 SD, built so the SD of all distances is 1.
  function spread(): ReturnType<typeof residualsFromTrend> {
    const sds = [-2.5, -1.5, -0.75, -0.25, 0.25, 0.75, 1.5, 2.5];
    const places = sds.map((sd, i) => ({
      id: `P${i}`,
      name: `Place ${i}`,
      x: i,
      y: sd,
      expected: 0,
      difference: sd,
      sd,
    }));
    return { places, spread: 1, ratio: false };
  }

  it('colours better above and worse below the trend for an indicator where higher is better', () => {
    const r = spread()!;
    const scale = residualScale(r, { direction: 'higher-is-better' });
    const better = ratingArm('better', RESIDUAL_BANDS.length);
    const worse = ratingArm('worse', RESIDUAL_BANDS.length);
    const colors = r.places.map((p) => scale.classOf(p)!.color);
    expect(colors).toEqual([
      worse[2],
      worse[1],
      worse[0],
      RATING_SAME,
      RATING_SAME,
      better[0],
      better[1],
      better[2],
    ]);
    expect(scale.classes.map((c) => c.sense)).toEqual([
      'better',
      'better',
      'better',
      'neutral',
      'worse',
      'worse',
      'worse',
    ]);
    expect(scale.classes[0]).toMatchObject({ side: 'above', from: 2, to: Infinity });
  });

  it('turns the sides round when lower is better: above the trend is worse', () => {
    const r = spread()!;
    const scale = residualScale(r, { direction: 'lower-is-better' });
    const top = scale.classOf(r.places[7])!;
    expect(top.sense).toBe('worse');
    expect(top.color).toBe(ratingArm('worse', 3)[2]);
    expect(scale.classOf(r.places[0])!.sense).toBe('better');
  });

  it('without a direction says only above and below: greens above, yellows below, never red', () => {
    const r = spread()!;
    const scale = residualScale(r, {});
    const senses = new Set(scale.classes.map((c) => c.sense));
    expect([...senses]).toEqual(['above', 'neutral', 'below']);
    expect(scale.classOf(r.places[7])!.color).toBe(aboveArm('higher', 3)[2]);
    expect(scale.classOf(r.places[0])!.color).toBe(aboveArm('lower', 3)[2]);
    expect(scale.classOf(r.places[3])!.color).toBe(ABOVE_SAME);
    const reds = ratingArm('worse', 10);
    expect(scale.classes.some((c) => reds.includes(c.color))).toBe(false);
  });

  it('lists only the classes that have places, and gives no class to a missing place', () => {
    const r = spread()!;
    const scale = residualScale({ ...r, places: r.places.slice(3, 5) }, {});
    expect(scale.classes.map((c) => c.side)).toEqual(['close']);
    expect(scale.classOf(undefined)).toBeUndefined();
  });

  it('for sensitive data colours only the named places, by side, and nothing across all places', () => {
    const r = spread()!;
    const named = new Set(['P0', 'P7']);
    const scale = residualScale(r, { sensitive: true, named });
    expect(scale.classes.map((c) => c.side)).toEqual(['above', 'unnamed', 'below']);
    expect(scale.classes.filter((c) => c.named).length).toBe(2);
    // Even a place 1.5 SD away is not coloured: it is not named.
    expect(scale.classOf(r.places[6])!.side).toBe('unnamed');
    expect(scale.classOf(r.places[7])!.sense).toBe('above');
    expect(scale.classOf(r.places[0])!.sense).toBe('below');
  });

  it('for crime and justice colours the named places worse above and better below (ADR-0098)', () => {
    const r = spread()!;
    const named = new Set(['P0', 'P7']);
    const scale = residualScale(r, { sensitive: true, named, direction: 'lower-is-better' });
    expect(scale.classOf(r.places[7])).toMatchObject({
      sense: 'worse',
      color: ratingArm('worse', 1)[0],
    });
    expect(scale.classOf(r.places[0])).toMatchObject({
      sense: 'better',
      color: ratingArm('better', 1)[0],
    });
    expect(scale.classOf(r.places[6])!.side).toBe('unnamed');
  });
});

describe('residualRows', () => {
  const r = residualsFromTrend(
    points([
      [1, 2],
      [2, 1],
      [3, 6],
      [4, 4],
    ]),
    { slope: 1, intercept: 0 },
  )!;

  it('lists every place farthest above first', () => {
    expect(residualRows(r).map((p) => p.id)).toEqual(['P2', 'P0', 'P3', 'P1']);
  });

  it('for sensitive data lists only the named places, alphabetically', () => {
    const rows = residualRows(r, { sensitive: true, named: new Set(['P2', 'P1']), locale: 'en' });
    // P1 is "Place I", P2 "Place H".
    expect(rows.map((p) => p.name)).toEqual(['Place H', 'Place I']);
  });
});
