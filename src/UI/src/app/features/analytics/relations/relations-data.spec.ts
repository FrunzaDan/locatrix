import { partialCorrelation, ranks, spearman } from '../../../shared/analytics/stats';
import { evidenceContext } from '../../../shared/analytics/evidence-relations';
import { splitRelations, testRelations } from '../../../testing/test-relations';
import {
  definitionOf,
  earlierRho,
  isConstant,
  prepareRelations,
  prepareSteps,
  relationForbidden,
  rowEvidenceInput,
  scanSteps,
  scanWith,
  strongestControl,
} from './relations-data';
import { ranksAt, RankScratch } from './relations-ranks';

const key = (id: string) => `xx-${id}/${id}`;

/** The values of two indicators at the places with both, as plain arrays. */
function common(a: readonly (number | null)[], b: readonly (number | null)[]) {
  const xs: number[] = [];
  const ys: number[] = [];
  a.forEach((v, i) => {
    const w = b[i];
    if (v !== null && w !== null) {
      xs.push(v);
      ys.push(w);
    }
  });
  return { xs, ys };
}

describe('relations-data', () => {
  const artifact = testRelations();
  const values = (id: string) => artifact.indicators.find((i) => i.indicatorId === id)!.values;

  it('ranks a subset of places from one sort, ties sharing their mean rank', () => {
    const set = prepareRelations(
      testRelations({
        indicators: [
          {
            datasetId: 'xx-t',
            indicatorId: 't',
            period: '2024',
            n: 6,
            category: 'economy',
            perInhabitant: false,
            values: [5, 1, 5, null, 3, 1],
          },
        ],
      }),
    );
    const scratch = new RankScratch(6);
    ranksAt(set.indicators[0], Int32Array.from([0, 1, 2, 5]), scratch.a);
    // Places 0, 1, 2, 5 hold 5, 1, 5, 1: ranks 3.5, 1.5, 3.5, 1.5 (as stats.ranks).
    expect([0, 1, 2, 5].map((i) => scratch.a[i])).toEqual(ranks([5, 1, 5, 1]));
  });

  it('ranks negative, tiny, huge and equal values (−0 and 0 too) as a sort by value does', () => {
    const jobs = artifact.indicators.find((i) => i.indicatorId === 'jobs')!;
    const odd = [3, -2, 0, -0, 1e-310, -1e300, 1e300, null, -2, 0.1 + 0.2, 0.3, -1e-310, 256, 255];
    const set = prepareRelations(testRelations({ indicators: [{ ...jobs, values: odd }] }));
    const present = odd.flatMap((v, i) => (v === null ? [] : [i]));
    const [p] = set.indicators;
    expect(present.map((i) => p.ranks[i])).toEqual(ranks(present.map((i) => odd[i]!)));
    expect(p.ranks[7]).toBeNaN();
    expect([...p.own]).toEqual(present);
    expect(p.distinct).toBe(11);
  });

  it('gives each control its own places when the controls have gaps', () => {
    const gaps: Record<string, (i: number) => boolean> = {
      jobs: (i) => i === 2,
      ageing: (i) => i % 9 === 4,
      income: (i) => i === 2,
    };
    const file = testRelations({
      indicators: artifact.indicators.map((x) => ({
        ...x,
        values: x.values.map((v, i) => (gaps[x.indicatorId]?.(i) ? null : v)),
      })),
    });
    const valuesOf = (k: string) =>
      file.indicators.find((i) => `${i.datasetId}/${i.indicatorId}` === k)!.values;
    const set = prepareRelations(file);
    let checked = 0;
    for (const picked of ['jobs', 'doctors', 'turnout']) {
      for (const row of scanWith(set, key(picked))!.rows) {
        for (const partial of row.stats.partials.filter((p) => p.applicable)) {
          const { indicator } = file.controls.find((c) => c.id === partial.id)!;
          const sides = [key(picked), row.key, `${indicator.datasetId}/${indicator.indicatorId}`];
          const all = sides.map(valuesOf);
          const at = file.places.flatMap((_, i) => (all.every((v) => v[i] !== null) ? [i] : []));
          const [x, y, z] = all.map((v) => at.map((i) => v[i]!));
          const expected = partialCorrelation(spearman(x, y)!, spearman(x, z)!, spearman(y, z)!);
          expect(partial.n, sides.join(' × ')).toBe(at.length);
          expect(partial.partial, sides.join(' × ')).toBeCloseTo(expected!, 10);
          checked++;
        }
      }
    }
    expect(checked).toBeGreaterThan(20);
  });

  it('finds the same near-copies whichever indicator was picked before', () => {
    const jobs = artifact.indicators.find((i) => i.indicatorId === 'jobs')!;
    const file = testRelations({
      indicators: [
        ...artifact.indicators,
        { ...jobs, datasetId: 'xx-jobs2', indicatorId: 'jobs2' },
      ],
    });
    const used = prepareRelations(file);
    const copies = (set: typeof used, id: string) =>
      scanWith(set, key(id))!.rows.map((r) => [r.key, r.copyOf]);
    for (const { indicatorId } of file.indicators) {
      expect(copies(used, indicatorId)).toEqual(copies(prepareRelations(file), indicatorId));
    }
    expect(copies(used, 'income')).toContainEqual([key('jobs2'), key('jobs')]);
  });

  it('pauses between indicators, pairs and near-copy checks', () => {
    const count = (steps: Generator<void, unknown, void>) => {
      let pauses = 0;
      while (!steps.next().done) {
        pauses++;
      }
      return pauses;
    };
    const n = artifact.indicators.length;
    expect(count(prepareSteps(artifact))).toBe(n);
    const set = prepareRelations(artifact);
    const { scanned } = scanWith(set, key('jobs'))!;
    expect(count(scanSteps(set, key('jobs')))).toBeGreaterThanOrEqual(n + scanned);
  });

  it('never computes justice against civic or identity, and counts the pairs it computed', () => {
    const scan = scanWith(prepareRelations(artifact), key('offences'))!;
    expect(scan.forbidden).toBe(2);
    expect(scan.rows.map((r) => r.key)).not.toContain(key('turnout'));
    expect(scan.rows.map((r) => r.key)).not.toContain(key('minority'));
    expect(scan.scanned).toBe(artifact.indicators.length - 1 - 2);
    expect(scan.scanned).toBe(scan.rows.length);
    expect(relationForbidden(artifact.indicators[5], artifact.indicators[4])).toBe(true);
  });

  it('counts a pair with an indicator that never varies apart from one with too few places', () => {
    const jobs = artifact.indicators.find((i) => i.indicatorId === 'jobs')!;
    const flat = {
      ...jobs,
      datasetId: 'xx-flat',
      indicatorId: 'flat',
      values: jobs.values.map(() => 0),
    };
    const few = {
      ...jobs,
      datasetId: 'xx-few',
      indicatorId: 'few',
      values: jobs.values.map((v, i) => (i < 20 ? v : null)),
    };
    const set = prepareRelations(
      testRelations({ indicators: [...artifact.indicators, flat, few] }),
    );
    const scan = scanWith(set, key('jobs'))!;
    expect([scan.tooFew, scan.constant]).toEqual([1, 1]);
    expect(isConstant(set.byKey.get(key('flat'))!)).toBe(true);
    expect(isConstant(scan.picked)).toBe(false);
  });

  it('gives Spearman ρ on the places with both values, strongest first', () => {
    const scan = scanWith(prepareRelations(artifact), key('jobs'))!;
    const doctors = scan.rows.find((r) => r.key === key('doctors'))!;
    const { xs, ys } = common(values('jobs'), values('doctors'));
    expect(doctors.stats.n).toBe(39);
    expect(doctors.stats.rho).toBeCloseTo(spearman(xs, ys)!, 12);
    const sizes = scan.rows.map((r) => Math.abs(r.stats.rho));
    expect(sizes).toEqual([...sizes].sort((a, b) => b - a));
  });

  it('gives the rank partial ρ of each control, by hand', () => {
    const scan = scanWith(prepareRelations(artifact), key('jobs'))!;
    const turnout = scan.rows.find((r) => r.key === key('turnout'))!;
    const jobs = values('jobs') as number[];
    const t = values('turnout') as number[];
    const age = values('ageing') as number[];
    const expected = partialCorrelation(
      spearman(jobs, t)!,
      spearman(jobs, age)!,
      spearman(t, age)!,
    );
    const partial = turnout.stats.partials.find((p) => p.id === 'age')!;
    expect(partial.applicable).toBe(true);
    expect(partial.partial).toBeCloseTo(expected!, 12);
    expect(strongestControl(turnout.stats)).not.toBeNull();
  });

  it('marks pairs true by definition and controls that do not apply', () => {
    const scan = scanWith(prepareRelations(artifact), key('ageing'))!;
    const share = scan.rows.find((r) => r.key === key('share65'))!;
    expect(share.definition).toBe('same-family');
    expect(share.copyOf).toBeNull();
    // The picked indicator is the age control: holding age says nothing.
    expect(share.stats.partials.find((p) => p.id === 'age')!.applicable).toBe(false);
    expect(share.stats.partials.find((p) => p.id === 'size')!.applicable).toBe(true);
    expect(definitionOf(artifact.indicators[0], artifact.indicators[3])).toBeNull();
    expect(
      definitionOf(artifact.indicators[3], {
        ...artifact.indicators[3],
        indicatorId: 'other',
      }),
    ).toBe('same-dataset');
    expect(
      definitionOf(artifact.indicators[3], {
        ...artifact.indicators[7],
        inputs: ['xx-jobs/jobs'],
      }),
    ).toBe('shared-input');
  });

  it('leaves out the same controls as the 2D ladder, for every pair', () => {
    // Size and grants both divide by the population: a shared input does not make size a measure of grants.
    const inputs = ['xx-population/population'];
    const file = testRelations({
      indicators: artifact.indicators.map((i) =>
        ['density', 'grants'].includes(i.indicatorId) ? { ...i, inputs } : i,
      ),
    });
    const { context } = splitRelations(file);
    const set = prepareRelations(file);
    for (const picked of file.indicators) {
      const scan = scanWith(set, key(picked.indicatorId))!;
      for (const row of scan.rows) {
        const inRelations = row.stats.partials.filter((p) => !p.applicable).map((p) => p.id);
        const in2d = evidenceContext(context, picked, row.prepared.indicator, null);
        expect(in2d.controlsNotApplicable, `${picked.indicatorId} × ${row.key}`).toEqual(
          inRelations,
        );
      }
    }
    const pair = evidenceContext(
      context,
      file.indicators.find((i) => i.indicatorId === 'grants')!,
      file.indicators.find((i) => i.indicatorId === 'jobs')!,
      null,
    );
    expect(pair.controlsNotApplicable).toEqual([]);
  });

  it('folds a near-copy under the row listed above it', () => {
    const jobs = artifact.indicators.find((i) => i.indicatorId === 'jobs')!;
    const set = prepareRelations(
      testRelations({
        indicators: [
          ...artifact.indicators,
          {
            ...jobs,
            datasetId: 'xx-jobs2',
            indicatorId: 'jobs2',
            values: jobs.values.map((v) => (v === null ? null : 2 * v + 1)),
          },
        ],
      }),
    );
    const scan = scanWith(set, key('income'))!;
    expect(scan.rows.find((r) => r.key === key('jobs2'))!.copyOf).toBe(key('jobs'));
    expect(scan.rows.find((r) => r.key === key('jobs'))!.copyOf).toBeNull();
    // Every folded row is a near-copy of its head (|ρ| ≥ 0.95 on the places with both), and listed below it.
    for (const row of scan.rows.filter((r) => r.copyOf !== null)) {
      const head = scan.rows.findIndex((r) => r.key === row.copyOf);
      const { xs, ys } = common(
        scan.rows[head].prepared.indicator.values,
        row.prepared.indicator.values,
      );
      expect(Math.abs(spearman(xs, ys)!)).toBeGreaterThanOrEqual(0.95);
      expect(head).toBeLessThan(scan.rows.indexOf(row));
    }
  });

  it('builds the evidence input of a row from the file', () => {
    const set = prepareRelations(artifact);
    const scan = scanWith(set, key('grants'))!;
    const row = scan.rows.find((r) => r.key === key('roads'))!;
    const input = rowEvidenceInput(set, scan, row);
    expect(input.points.length).toBe(40);
    const fourth = input.points[3];
    expect([fourth.id, fourth.parent, fourth.registerRatio, fourth.population]).toEqual([
      'XX_4',
      'XX4',
      2.4,
      artifact.population[3],
    ]);
    expect(Object.keys(input.points[0].controls!)).toEqual(['size', 'wealth', 'age']);
    expect(input.perInhabitant).toEqual({ x: true, y: true });
    expect(input.scanned).toBe(scan.scanned);
    expect(input.controlIds).toEqual(['size', 'wealth', 'age']);
    expect(input.sensitive).toBe(false);
    expect(input.levelPlaces).toBe(40);
  });

  it('gives ρ at the earlier periods only when both sides have one', () => {
    const doctors = artifact.indicators.find((i) => i.indicatorId === 'doctors')!;
    const jobs = artifact.indicators.find((i) => i.indicatorId === 'jobs')!;
    expect(earlierRho(doctors, jobs)).toEqual([]);
    const later = { ...jobs, earlierPeriod: '2018', earlierValues: jobs.values };
    const [earlier] = earlierRho(doctors, later);
    const { xs, ys } = common(doctors.earlierValues!, jobs.values);
    expect(earlier.period).toBe('2019/2018');
    expect(earlier.n).toBe(39);
    expect(earlier.rho).toBeCloseTo(spearman(xs, ys)!, 12);
  });
});
