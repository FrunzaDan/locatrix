import { IndicatorLink, LinkLevel } from '../../../interfaces/links';
import {
  changeLink,
  changeVerdict,
  controlVerdict,
  correlationLink,
  filterLinks,
  holdsWithin,
  linksChance,
  linksMethodNotes,
  linksSelection,
  linksYears,
  movesTogether,
  orderedLevels,
  parseSort,
  sortLinks,
  survivesControls,
  weakestPartial,
} from './links';

function link(rho: number, partials: number[], n = 100, extra: Partial<IndicatorLink> = {}) {
  return {
    x: { datasetId: 'a', indicatorId: 'x', period: '2024' },
    y: { datasetId: 'b', indicatorId: 'y', period: '2024' },
    n,
    pearsonR: rho,
    spearmanRho: rho,
    controls: partials.map((p, i) => ({ controlId: `c${i}`, n, partialRho: p })),
    ...extra,
  } satisfies IndicatorLink;
}

describe('controlVerdict', () => {
  it('holds when the sign stays and at least half of ρ is left', () => {
    expect(controlVerdict(0.8, 0.6)).toBe('holds');
    expect(controlVerdict(0.8, 0.4)).toBe('holds');
    expect(controlVerdict(-0.8, -0.5)).toBe('holds');
  });
  it('weakens when the sign stays, the floor is passed, but under half of ρ is left', () => {
    expect(controlVerdict(0.9, 0.35)).toBe('weakens');
  });
  it('weakens, not vanishes, under the floor while at least half of ρ is left', () => {
    expect(controlVerdict(0.31, 0.29)).toBe('weakens');
    expect(controlVerdict(-0.5, -0.25)).toBe('weakens');
    expect(controlVerdict(0.5, 0.24)).toBe('vanishes');
  });
  it('vanishes under the floor and under half of ρ, or with the other sign', () => {
    expect(controlVerdict(0.31, -0.29)).toBe('vanishes');
    expect(controlVerdict(0.8, 0.29)).toBe('vanishes');
    expect(controlVerdict(0.8, -0.1)).toBe('vanishes');
    expect(controlVerdict(0.8, Number.NaN)).toBe('vanishes');
  });
  it('flips when the sign reverses past the floor', () => {
    expect(controlVerdict(0.7, -0.4)).toBe('flips');
    expect(controlVerdict(-0.7, 0.3)).toBe('flips');
  });
});

describe('changeVerdict', () => {
  it('moves together with the sign of ρ at 0.2 or more', () => {
    expect(changeVerdict(0.8, 0.2)).toBe('together');
    expect(changeVerdict(-0.7, -0.45)).toBe('together');
  });
  it('is not in changes under 0.2, whatever the sign', () => {
    expect(changeVerdict(0.8, 0.19)).toBe('none');
    expect(changeVerdict(0.8, -0.1)).toBe('none');
    expect(changeVerdict(0.8, Number.NaN)).toBe('none');
  });
  it('is opposite in changes with the other sign at 0.2 or more', () => {
    expect(changeVerdict(0.8, -0.3)).toBe('opposite');
    expect(changeVerdict(-0.6, 0.25)).toBe('opposite');
  });
});

describe('movesTogether', () => {
  const change = (spearmanRho: number) => ({
    fromX: '2015',
    fromY: '2015',
    kind: 'percent',
    n: 40,
    spearmanRho,
  });
  it('needs a change test that moves with the link', () => {
    expect(movesTogether(link(0.7, [], 40, { change: change(0.3) }))).toBe(true);
    expect(movesTogether(link(0.7, [], 40, { change: change(-0.3) }))).toBe(false);
    expect(movesTogether(link(0.7, [], 40, { change: change(0.1) }))).toBe(false);
    expect(movesTogether(link(0.7, []))).toBe(false);
  });
  it('filters with the change toggle', () => {
    const links = [link(0.7, [], 40, { change: change(0.3) }), link(0.6, [])];
    const filter = { categoryOf: () => null, categories: null, survive: false, within: false };
    expect(filterLinks(links, { ...filter, change: true })).toEqual([links[0]]);
    expect(filterLinks(links, filter)).toHaveLength(2);
  });
  it('opens Correlation 2D on the two % changes, each from its own earlier year', () => {
    const l = link(0.7, [], 40, {
      x: { datasetId: 'xx-a', indicatorId: 'a', period: '2025' },
      change: { ...change(0.3), fromX: '2015', fromY: '2014' },
    });
    expect(changeLink(l, l.change!, 'lau')).toEqual({
      commands: ['/analytics'],
      queryParams: {
        tab: 'correlation',
        x: 'xx-a/a',
        xperiod: '2025',
        y: 'b/y',
        yperiod: '2024',
        level: 'lau',
        xfrom: '2015',
        yfrom: '2014',
      },
    });
  });
});

describe('survivesControls', () => {
  it('needs every control to keep |partial ρ| ≥ 0.3 with the sign of ρ', () => {
    expect(survivesControls(link(0.7, [0.6, 0.35]))).toBe(true);
    expect(survivesControls(link(0.7, [0.6, 0.2]))).toBe(false);
    // Weakened, but under the floor of 0.3 the filter promises.
    expect(survivesControls(link(0.31, [0.29]))).toBe(false);
    expect(survivesControls(link(0.7, [0.6, -0.5]))).toBe(false);
  });
  it('does not qualify a link without controls', () => {
    expect(survivesControls(link(0.9, []))).toBe(false);
  });
});

describe('holdsWithin', () => {
  it('needs more same-sign than opposite-sign parents and two thirds of them', () => {
    expect(holdsWithin({ parentLevel: 'p', groups: 21, sameSign: 18, oppositeSign: 3 })).toBe(true);
    expect(holdsWithin({ parentLevel: 'p', groups: 21, sameSign: 13, oppositeSign: 8 })).toBe(
      false,
    );
    expect(holdsWithin({ parentLevel: 'p', groups: 3, sameSign: 2, oppositeSign: 1 })).toBe(true);
    expect(holdsWithin({ parentLevel: 'p', groups: 4, sameSign: 2, oppositeSign: 2 })).toBe(false);
    expect(holdsWithin(undefined)).toBe(false);
  });
});

describe('sortLinks', () => {
  const links = [link(0.6, [0.5], 50), link(-0.9, [0.1], 40), link(0.7, [0.65, 0.3], 300)];
  it('sorts by |ρ| by default, by the weakest partial ρ, or by n', () => {
    expect(sortLinks(links, 'rho').map((l) => l.spearmanRho)).toEqual([-0.9, 0.7, 0.6]);
    expect(sortLinks(links, 'partial').map((l) => weakestPartial(l))).toEqual([0.5, 0.3, 0.1]);
    expect(sortLinks(links, 'n').map((l) => l.n)).toEqual([300, 50, 40]);
  });
  it('does not change the input', () => {
    const before = [...links];
    sortLinks(links, 'n');
    expect(links).toEqual(before);
  });
  it('parses a sort or falls back to null', () => {
    expect(parseSort('partial')).toBe('partial');
    expect(parseSort('rank')).toBeNull();
  });
});

describe('filterLinks', () => {
  const cats: Record<string, string> = { a: 'health', b: 'economy', c: 'safety' };
  const base = { categoryOf: (id: string) => cats[id] ?? null, survive: false, within: false };
  const links = [
    link(0.7, [0.6]),
    link(0.7, [0.1], 100, { y: { datasetId: 'c', indicatorId: 'y', period: '2024' } }),
  ];
  it('keeps a link when X or Y is in a chosen category', () => {
    expect(filterLinks(links, { ...base, categories: ['safety'] })).toHaveLength(1);
    expect(filterLinks(links, { ...base, categories: ['health'] })).toHaveLength(2);
    expect(filterLinks(links, { ...base, categories: ['civic'] })).toHaveLength(0);
    expect(filterLinks(links, { ...base, categories: null })).toHaveLength(2);
  });
  it('applies the two toggles', () => {
    expect(filterLinks(links, { ...base, categories: null, survive: true })).toHaveLength(1);
    expect(filterLinks(links, { ...base, categories: null, within: true })).toHaveLength(0);
  });
});

describe('orderedLevels', () => {
  const level = (id: string, countryCode = 'XX'): LinkLevel => ({
    countryCode,
    level: id,
    indicatorsTested: 0,
    pairsTested: 0,
    pairsStrong: 0,
    controls: [],
    links: [],
  });
  it("follows the country's level order, leaves other countries out", () => {
    const got = orderedLevels(
      [level('lau'), level('other', 'YY'), level('nuts3'), level('odd')],
      'XX',
      ['country', 'nuts3', 'lau'],
    );
    expect(got.map((l) => l.level)).toEqual(['nuts3', 'lau', 'odd']);
  });
});

describe('correlationLink', () => {
  const l = link(0.7, [0.5]);
  it('opens the 2D tab with both sides and the level', () => {
    expect(correlationLink(l, 'nuts3')).toEqual({
      commands: ['/analytics'],
      queryParams: {
        tab: 'correlation',
        x: 'a/x',
        xperiod: '2024',
        y: 'b/y',
        yperiod: '2024',
        level: 'nuts3',
      },
    });
  });
  it('opens the 3D tab with the control as Z', () => {
    const got = correlationLink(l, 'nuts3', { datasetId: 'p', indicatorId: 'pop', period: '2023' });
    expect(got.queryParams).toMatchObject({ tab: 'correlation3d', z: 'p/pop', zperiod: '2023' });
  });
});

describe('linksMethodNotes', () => {
  it('states in the download every rule shown above the list', () => {
    const notes = linksMethodNotes('App');
    for (const rule of [linksYears(), linksSelection(), linksChance()]) {
      expect(notes).toContain(rule);
    }
  });
});
