import {
  DENOMINATOR_PERMUTATIONS,
  Evidence,
  EvidenceCheck,
  EvidenceCheckId,
  EvidenceGrade,
  EvidenceGradeReason,
  evidenceControlVerdict,
  EvidencePoint,
  EvidenceStatus,
  fastRanks,
  fastSpearman,
  gradeEvidence,
  REGISTER_RATIO,
  rhoPValue,
  weighEvidence,
} from './evidence';
import { partOf, rankSide, ranksOfPart } from './evidence-stats';
import { definitionOf, earlierFilesOf, EvidenceSide, evidenceContext } from './evidence-relations';
import { ranks, spearman } from './stats';
import {
  RELATION_PLACES,
  relationsEvidence,
  splitRelations,
  testRelations,
} from '../../testing/test-relations';

/** A deterministic generator in [0, 1) (linear congruential), for hand-made cases. */
function generator(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}

const find = (e: Evidence, id: EvidenceCheckId, controlId?: string): EvidenceCheck =>
  e.checks.find((c) => c.id === id && (controlId === undefined || c.controlId === controlId))!;

/** The evidence of two fixture indicators, with everything the relations file gives. */
function fixturePair(xId: string, yId: string, extra: { sensitive?: boolean } = {}): Evidence {
  const artifact = testRelations();
  const xe = artifact.indicators.find((i) => i.indicatorId === xId)!;
  const ye = artifact.indicators.find((i) => i.indicatorId === yId)!;
  const context = relationsEvidence(artifact, xe, ye);
  const points = artifact.places.flatMap((id, i) => {
    const x = xe.values[i];
    const y = ye.values[i];
    return x === null || y === null ? [] : [context.point(id, x, y)];
  });
  return weighEvidence({
    ...context,
    points,
    missingPopulations: context.missingPopulationsOf(new Set(points.map((p) => p.id))),
    ...extra,
  });
}

describe('evidence: small statistics', () => {
  it('ranks as stats.ranks does, ties averaged', () => {
    const values = [3, 1, 4, 1, 5, 9, 2, 6, 5, 3, 5];
    expect(Array.from(fastRanks(values))).toEqual(ranks(values));
  });

  it('ranks long lists as stats.ranks does: ties, both zeros, values a 32-bit float cannot tell apart', () => {
    const next = generator(3);
    const lists = [
      () => next() * 200 - 100,
      () => Math.floor(next() * 5),
      () => (next() < 0.5 ? 0 : next() < 0.5 ? -0 : next() - 0.5),
      () => 1e6 + Math.floor(next() * 300) * 1e-6,
      () => (next() - 0.5) * 1e-60,
      () => (next() - 0.5) * 1e300,
    ].map((make) => Array.from({ length: 700 }, make));
    for (const values of lists) {
      expect(Array.from(fastRanks(values))).toEqual(ranks(values));
    }
  });

  it('gives the ranks of part of the places from the order of all of them', () => {
    const next = generator(17);
    for (const n of [12, 400]) {
      const values = Array.from({ length: n }, () => Math.round(next() * 40));
      const keep = values.map(() => next() < 0.7);
      expect(
        Array.from(
          ranksOfPart(
            rankSide(values),
            partOf(n, (i) => keep[i]),
          ),
        ),
      ).toEqual(ranks(values.filter((_, i) => keep[i])));
    }
  });

  it('gives Spearman ρ as stats.spearman does', () => {
    const next = generator(5);
    const xs = Array.from({ length: 50 }, () => Math.round(next() * 20));
    const ys = xs.map((x) => x + Math.round(next() * 10));
    expect(fastSpearman(xs, ys)!).toBeCloseTo(spearman(xs, ys)!, 12);
  });

  it('gives the two-sided p of ρ from the Fisher interval', () => {
    // z = atanh(0.4) · √39 / 1.06 = 2.496 → p ≈ 0.0126.
    expect(rhoPValue(0.4, 42)!).toBeCloseTo(0.0126, 3);
    expect(rhoPValue(0, 42)!).toBeCloseTo(1, 6);
  });

  it('words what a control did as the links do from |ρ| 0.3, and by half of |ρ| below', () => {
    expect(evidenceControlVerdict(0.6, 0.5)).toBe('holds');
    expect(evidenceControlVerdict(0.8, 0.35)).toBe('weakens');
    expect(evidenceControlVerdict(0.31, 0.29)).toBe('weakens');
    expect(evidenceControlVerdict(0.6, 0.1)).toBe('vanishes');
    expect(evidenceControlVerdict(0.6, -0.4)).toBe('flips');
    expect(evidenceControlVerdict(0.28, 0.58)).toBe('strengthens');
    expect(evidenceControlVerdict(0.2, 0.15)).toBe('holds');
    expect(evidenceControlVerdict(0.2, 0.05)).toBe('vanishes');
    expect(evidenceControlVerdict(0.2, -0.12)).toBe('flips');
  });
});

describe('evidence: the checks on the relations fixture', () => {
  it('calls the two per-inhabitant indicators with unrelated numerators a shared denominator', () => {
    const e = fixturePair('grants', 'roads');
    const denominator = find(e, 'denominator');
    expect(Math.abs(e.rho!)).toBeGreaterThan(0.5);
    expect(denominator.status).toBe('fail');
    expect(denominator.values['permutations']).toBe(DENOMINATOR_PERMUTATIONS);
    expect(Number(denominator.values['nullLow'])).toBeLessThanOrEqual(e.rho!);
    expect(Number(denominator.values['nullHigh'])).toBeGreaterThanOrEqual(e.rho!);
    expect(e.grade).toBe('definition');
    expect(e.gradeReason).toBe('shared-denominator');
  });

  it('gives the same null every time (fixed seed)', () => {
    const a = find(fixturePair('grants', 'roads'), 'denominator');
    const b = find(fixturePair('grants', 'roads'), 'denominator');
    expect(a.values).toEqual(b.values);
  });

  it('calls a pair of one family true by definition', () => {
    const e = fixturePair('ageing', 'share65');
    expect(find(e, 'definition')).toEqual(
      expect.objectContaining({ status: 'fail', values: { reason: 'same-family' } }),
    );
    expect(e.grade).toBe('definition');
    // The age control is not applied to a pair of its own family.
    expect(find(e, 'control', 'age').status).toBe('na');
  });

  it('weighs places far above their census residents only for a per-inhabitant side', () => {
    const e = fixturePair('income', 'jobs');
    const register = find(e, 'register');
    expect(register.values['count']).toBe(2);
    expect(register.values['ratio']).toBe(REGISTER_RATIO);
    expect(find(fixturePair('density', 'jobs'), 'register').status).toBe('na');
  });

  it('reads the earlier period only when both sides have one', () => {
    expect(find(fixturePair('doctors', 'density'), 'earlier').status).toBe('na');
    const artifact = testRelations();
    const doctors = artifact.indicators.find((i) => i.indicatorId === 'doctors')!;
    const twin = { ...doctors, indicatorId: 'doctors2', datasetId: 'xx-doctors2' };
    const context = relationsEvidence(
      { ...artifact, indicators: [...artifact.indicators, twin] },
      doctors,
      twin,
    );
    expect(context.earlier?.[0]).toEqual(
      expect.objectContaining({ period: '2019', n: RELATION_PLACES - 1 }),
    );
    expect(context.earlier![0].rho).toBeCloseTo(1, 6);
  });

  it('says so when the earlier values exist but were not read, and never grades the pattern robust', () => {
    const artifact = testRelations();
    const doctors = artifact.indicators.find((i) => i.indicatorId === 'doctors')!;
    const twin = { ...doctors, indicatorId: 'doctors2', datasetId: 'xx-doctors2' };
    const { context } = splitRelations({ ...artifact, indicators: [...artifact.indicators, twin] });
    const check = (earlier: Parameters<typeof evidenceContext>[3]) =>
      find(
        weighEvidence({
          ...evidenceContext(context, doctors, twin, earlier),
          points: artifact.places.map((id, i) => ({ id, x: i, y: i + (i % 3) })),
        }),
        'earlier',
      );
    expect(earlierFilesOf(context, doctors, twin)).not.toBeNull();
    expect(check(null)).toEqual(
      expect.objectContaining({ status: 'na', values: { reason: 'not-loaded' } }),
    );
    // Values of another list of places are not set beside each other.
    expect(check({ x: [1, 2, 3], y: doctors.earlierValues! }).values).toEqual({
      reason: 'not-loaded',
    });
    expect(check({ x: doctors.earlierValues!, y: doctors.earlierValues! }).status).not.toBe('na');
    // Nothing to read: another period than the file's, or a computed side. The check is then simply not made.
    for (const x of [
      { ...doctors, period: '2022' },
      { ...doctors, computed: true },
    ]) {
      expect(earlierFilesOf(context, x, twin)).toBeNull();
      expect(evidenceContext(context, x, twin, null).earlierNotLoaded).toBeUndefined();
    }
  });

  it('knows what a computed side is made of (ADR-0092)', () => {
    const ref = (id: string) => ({ datasetId: `xx-${id}`, indicatorId: id });
    const ratio = (a: string, b: string, perInhabitant = false): EvidenceSide => ({
      ...ref(a),
      indicatorId: `${a}~over~${b}`,
      madeOf: { a: ref(a), b: ref(b), perInhabitant },
    });
    const of = (x: EvidenceSide, y: EvidenceSide) => definitionOf(x, y, undefined, undefined);
    // Voters ÷ population against the population, or against the voters, in either order.
    const perHead = ratio('voters', 'people', true);
    expect(of(perHead, ref('people'))).toBe('shared-input');
    expect(of(ref('people'), perHead)).toBe('shared-input');
    expect(of(perHead, ref('voters'))).toBe('shared-input');
    expect(of(ratio('beds', 'rooms'), ratio('guests', 'rooms'))).toBe('shared-input');
    // Two sides divided by the population are the shared-population check's.
    expect(of(perHead, ratio('doctors', 'people', true))).toBeUndefined();
    expect(of(perHead, ref('rain'))).toBeUndefined();

    const { context } = splitRelations(testRelations());
    const both = evidenceContext(context, perHead, ratio('doctors', 'people', true), null);
    expect(both.perInhabitant).toEqual({ x: true, y: true });
    const own = evidenceContext(context, perHead, ref('people'), null);
    const points = context.places.map((id, i) => own.point(id, 100 - i, i));
    expect(weighEvidence({ ...own, points }).grade).toBe('definition');
  });

  it('counts the coverage and the mostly-zero side', () => {
    const e = fixturePair('rare', 'density');
    expect(find(e, 'zeros').status).toBe('warn');
    expect(find(e, 'zeros').values['zerosX']).toBeCloseTo(35 / 40, 6);
    const doctors = fixturePair('doctors', 'density');
    expect(find(doctors, 'coverage').values).toEqual(
      expect.objectContaining({ n: RELATION_PLACES - 1, levelPlaces: RELATION_PLACES }),
    );
  });

  it('tests the three controls, within the four parents, and names no place for a sensitive side', () => {
    const e = fixturePair('jobs', 'turnout', { sensitive: true });
    expect(e.checks.filter((c) => c.id === 'control').map((c) => c.controlId)).toEqual([
      'size',
      'wealth',
      'age',
    ]);
    expect(find(e, 'within').status).not.toBe('na');
    expect(find(e, 'one-place').values['place']).toBeNull();
    expect(
      fixturePair('jobs', 'turnout').checks.find((c) => c.id === 'one-place')?.values['place'],
    ).toMatch(/^XX_/);
  });

  it('leaves chance out for a pair the reader chose and counts it after a scan', () => {
    const artifact = testRelations();
    const e = fixturePair('jobs', 'income');
    expect(find(e, 'chance').status).toBe('na');
    const points = artifact.places.map((id, i) => ({
      id,
      x: artifact.indicators[3].values[i]!,
      y: artifact.indicators[1].values[i]!,
    }));
    const scanned = weighEvidence({ points, scanned: 300 });
    expect(find(scanned, 'chance').values['expected']).toBeCloseTo(
      rhoPValue(scanned.rho!, scanned.n)! * 300,
      9,
    );
  });
});

describe('evidence: hand-made cases', () => {
  it('finds a pattern that vanishes under a control', () => {
    const next = generator(11);
    const points: EvidencePoint[] = Array.from({ length: 120 }, (_, i) => {
      const z = next() * 100;
      return { id: `P${i}`, x: z + 15 * next(), y: z + 15 * next(), controls: { size: z } };
    });
    const e = weighEvidence({ points, controlIds: ['size'] });
    expect(e.rho!).toBeGreaterThan(0.8);
    expect(find(e, 'control', 'size').values['verdict']).toBe('vanishes');
    expect(e.grade).toBe('explained');
    expect(e.gradeControl).toBe('size');
  });

  it('finds a pattern between parents that reverses inside them (Simpson)', () => {
    const next = generator(23);
    const points: EvidencePoint[] = [];
    for (let g = 0; g < 5; g++) {
      for (let i = 0; i < 12; i++) {
        const local = next() * 10;
        points.push({
          id: `P${g}-${i}`,
          parent: `G${g}`,
          x: g * 20 + local,
          y: g * 20 - local + next(),
          controls: { size: next() },
        });
      }
    }
    const e = weighEvidence({ points, controlIds: ['size'] });
    const within = find(e, 'within');
    expect(e.rho!).toBeGreaterThan(0.5);
    expect(within.status).toBe('fail');
    expect(within.values['opposite']).toBe(5);
    expect(Number(within.values['betweenX'])).toBeGreaterThan(0.8);
    expect(e.grade).toBe('fragile');
    expect(e.gradeReason).toBe('within-flips');
  });

  it('finds the one place that carries a pattern', () => {
    const next = generator(31);
    const points: EvidencePoint[] = Array.from({ length: 14 }, (_, i) => ({
      id: `P${i}`,
      x: i,
      y: next() * 10 + (i % 3 === 0 ? 4 : 0),
    }));
    points.push({ id: 'BIG', x: 1000, y: 1000 });
    const e = weighEvidence({ points });
    const one = find(e, 'one-place');
    expect(one.values['place']).toBe('BIG');
    const rest = points.filter((p) => p.id !== 'BIG');
    expect(Number(one.values['rhoWithout'])).toBeCloseTo(
      spearman(
        rest.map((p) => p.x),
        rest.map((p) => p.y),
      )!,
      12,
    );
    expect(Number(one.values['shift'])).toBeLessThan(0);
    expect(['warn', 'fail']).toContain(one.status);
    expect(
      weighEvidence({ points, sensitive: true }).checks.find((c) => c.id === 'one-place')?.values[
        'place'
      ],
    ).toBeNull();
  });

  it('gives the exact ρ without the place when values tie', () => {
    const next = generator(41);
    const points: EvidencePoint[] = Array.from({ length: 60 }, (_, i) => ({
      id: `P${i}`,
      x: Math.round(next() * 4),
      y: Math.round(next() * 3) + (i % 2),
    }));
    const one = find(weighEvidence({ points }), 'one-place');
    const rest = points.filter((p) => p.id !== one.values['place']);
    expect(Number(one.values['rhoWithout'])).toBeCloseTo(
      spearman(
        rest.map((p) => p.x),
        rest.map((p) => p.y),
      )!,
      12,
    );
  });

  it('reads each check over its own places: those with the control, with a parent, not far above the census', () => {
    const next = generator(53);
    const points: EvidencePoint[] = Array.from({ length: 300 }, (_, i) => {
      const x = Math.round(next() * 30);
      return {
        id: `P${i}`,
        x,
        y: x + Math.round(next() * 40),
        ...(i % 7 ? { parent: `G${i % 5}` } : {}),
        ...(i % 4 ? { controls: { size: next() } } : {}),
        registerRatio: i % 9 ? 1 : 2,
      };
    });
    const e = weighEvidence({
      points,
      controlIds: ['size'],
      perInhabitant: { x: true, y: false },
    });
    const rhoOf = (part: readonly EvidencePoint[]) =>
      spearman(
        part.map((p) => p.x),
        part.map((p) => p.y),
      )!;
    const control = find(e, 'control', 'size').values;
    expect(control['n']).toBe(225);
    expect(Number(control['rho'])).toBeCloseTo(rhoOf(points.filter((_, i) => i % 4)), 12);
    const register = find(e, 'register').values;
    expect(register['count']).toBe(34);
    expect(Number(register['rhoWithout'])).toBeCloseTo(rhoOf(points.filter((_, i) => i % 9)), 12);
    const within = [0, 1, 2, 3, 4].map((g) => rhoOf(points.filter((p) => p.parent === `G${g}`)));
    expect(find(e, 'within').values['groups']).toBe(5);
    expect(Number(find(e, 'within').values['medianRho'])).toBeCloseTo(
      within.sort((a, b) => a - b)[2],
      12,
    );
  });

  it('is too few under ten places, with every other check n/a', () => {
    const e = weighEvidence({ points: [1, 2, 3, 4, 5].map((v) => ({ id: `P${v}`, x: v, y: v })) });
    expect(e.grade).toBe('too-few');
    expect(
      e.checks
        .filter(
          (c) =>
            c.id !== 'strength' && c.id !== 'coverage' && c.id !== 'zeros' && c.id !== 'definition',
        )
        .every((c) => c.status === 'na'),
    ).toBe(true);
  });

  it('weighs 3,181 places in time', () => {
    const next = generator(7);
    const points: EvidencePoint[] = Array.from({ length: 3181 }, (_, i) => {
      const pop = 500 + 50000 * next() ** 3;
      const z = next();
      return {
        id: `P${i}`,
        x: (z * 1000 + 300 * next()) / pop,
        y: (z * 50 + 20 * next()) / pop,
        parent: `G${i % 41}`,
        population: pop,
        registerRatio: 1 + 0.6 * next() ** 8,
        controls: { size: next(), wealth: z, age: next() },
      };
    });
    const input = {
      points,
      controlIds: ['size', 'wealth', 'age'],
      perInhabitant: { x: true, y: true },
      definition: null,
      levelPlaces: 3181,
      earlier: [{ period: '2019', rho: 0.3, n: 3000 }],
      scanned: 300,
    };
    weighEvidence(input);
    let t = performance.now();
    weighEvidence(input, { skip: ['denominator'] });
    const fast = performance.now() - t;
    t = performance.now();
    weighEvidence(input);
    const full = performance.now() - t;
    console.info(
      `weighEvidence at 3,181 places: ${fast.toFixed(1)} ms without the shuffles, ${full.toFixed(1)} ms with`,
    );
    expect(fast).toBeLessThan(40);
    expect(full).toBeLessThan(250);
  });
});

describe('evidence: the grade rules', () => {
  const c = (
    id: EvidenceCheckId,
    status: EvidenceStatus,
    values: Record<string, string | number | null> = {},
    controlId?: string,
  ): EvidenceCheck => (controlId ? { id, status, values, controlId } : { id, status, values });
  const strong = c('strength', 'pass');
  const held = c('control', 'pass', { verdict: 'holds' }, 'size');
  const cases: [
    string,
    number,
    readonly EvidenceCheck[],
    EvidenceGrade,
    EvidenceGradeReason,
    string?,
  ][] = [
    ['few places', 8, [strong, held], 'too-few', 'few-places'],
    ['by definition', 100, [strong, held, c('definition', 'fail')], 'definition', 'by-definition'],
    ['one dataset', 100, [strong, held, c('definition', 'warn')], 'same-dataset', 'same-dataset'],
    [
      'shared denominator',
      100,
      [strong, held, c('denominator', 'fail')],
      'definition',
      'shared-denominator',
    ],
    [
      'interval includes 0',
      100,
      [c('strength', 'fail'), held],
      'fragile',
      'interval-includes-zero',
    ],
    ['chance', 100, [strong, held, c('chance', 'warn')], 'fragile', 'chance'],
    [
      'control flips',
      100,
      [strong, held, c('control', 'fail', { verdict: 'flips' }, 'age')],
      'explained',
      'control-flips',
      'age',
    ],
    [
      'control vanishes',
      100,
      [strong, c('control', 'fail', { verdict: 'vanishes' }, 'wealth')],
      'explained',
      'control-vanishes',
      'wealth',
    ],
    ['one place', 100, [strong, held, c('one-place', 'fail')], 'fragile', 'one-place'],
    ['within flips', 100, [strong, held, c('within', 'fail')], 'fragile', 'within-flips'],
    ['earlier flipped', 100, [strong, held, c('earlier', 'fail')], 'fragile', 'earlier-flipped'],
    [
      'control weakens',
      100,
      [strong, held, c('control', 'warn', { verdict: 'weakens' }, 'age')],
      'partly',
      'control-weakens',
      'age',
    ],
    ['within mixed', 100, [strong, held, c('within', 'warn')], 'partly', 'within-mixed'],
    ['one place moves', 100, [strong, held, c('one-place', 'warn')], 'partly', 'one-place-moves'],
    ['register moves', 100, [strong, held, c('register', 'warn')], 'partly', 'register-moves'],
    [
      'part denominator',
      100,
      [strong, held, c('denominator', 'warn')],
      'partly',
      'denominator-part',
    ],
    ['mostly one value', 100, [strong, held, c('zeros', 'warn')], 'partly', 'mostly-one-value'],
    ['no control', 100, [strong, c('control', 'na', {}, 'size')], 'partly', 'no-control'],
    [
      'earlier values not loaded',
      100,
      [strong, held, c('earlier', 'na', { reason: 'not-loaded' })],
      'partly',
      'earlier-not-loaded',
    ],
    [
      'all hold',
      100,
      [strong, held, c('within', 'pass'), c('linear', 'warn'), c('coverage', 'warn')],
      'robust',
      'all-hold',
    ],
  ];
  for (const [name, n, checks, grade, reason, control] of cases) {
    it(`grades "${name}" ${grade}`, () => {
      const result = gradeEvidence(n, 0.5, checks);
      expect(result.grade).toBe(grade);
      expect(result.reason).toBe(reason);
      expect(result.control).toBe(control);
    });
  }

  it('is too few without variation', () => {
    expect(gradeEvidence(50, null, [strong]).reason).toBe('no-variation');
  });
});
