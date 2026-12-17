import { matchNeighbours, MatchInput } from './groups-match';

const bands = (ids: string[], band = 0) => new Map(ids.map((id) => [id, band]));

function input(
  over: Partial<MatchInput> & Pick<MatchInput, 'groups'>,
  values: Record<string, number>,
) {
  const ids = Object.keys(values);
  return {
    value: (id: string) => values[id],
    parentOf: () => 'P',
    bandOf: bands(ids),
    ...over,
  } satisfies MatchInput;
}

describe('matchNeighbours', () => {
  it('compares a place with the median of the other groups in its parent and fifth (hand-checked)', () => {
    // Group A: a1 = 10. Group B: b1 = 2, b2 = 4, b3 = 9. Reference of a1 = median(2,4,9) = 4, difference 6.
    // References of b1..b3 = [10] only (1 place): too few.
    const values = { a1: 10, b1: 2, b2: 4, b3: 9 };
    const r = matchNeighbours(
      input(
        {
          groups: [
            { key: 'A', ids: ['a1'] },
            { key: 'B', ids: ['b1', 'b2', 'b3'] },
          ],
        },
        values,
      ),
    );
    expect(r.places.get('a1')?.reference).toBe(4);
    expect(r.places.get('a1')?.difference).toBe(6);
    expect(r.places.get('b1')?.difference).toBeNull();
    expect(r.places.get('b1')?.references).toBe(1);
    const a = r.groups[0];
    expect([a.n, a.median, a.above, a.aboveShare, a.without]).toEqual([1, 6, 1, 1, 0]);
    const b = r.groups[1];
    expect([b.places, b.n, b.without, b.median]).toEqual([3, 0, 3, null]);
    expect(r.without).toBe(3);
  });

  it('needs at least three reference places, and the threshold can change', () => {
    const values = { a1: 5, b1: 1, b2: 3 };
    const groups = [
      { key: 'A', ids: ['a1'] },
      { key: 'B', ids: ['b1', 'b2'] },
    ];
    expect(matchNeighbours(input({ groups }, values)).places.get('a1')?.difference).toBeNull();
    expect(
      matchNeighbours(input({ groups, minReference: 2 }, values)).places.get('a1')?.difference,
    ).toBe(3); // median(1,3) = 2
  });

  it('never uses places of the own group, nor of another parent or fifth', () => {
    const values = { a1: 10, a2: 100, b1: 1, b2: 2, b3: 3, c1: 50, c2: 60, c3: 70 };
    const parent: Record<string, string> = {
      a1: 'X',
      a2: 'X',
      b1: 'X',
      b2: 'X',
      b3: 'X',
      c1: 'Y',
      c2: 'Y',
      c3: 'Y',
    };
    const r = matchNeighbours(
      input(
        {
          groups: [
            { key: 'A', ids: ['a1', 'a2'] },
            { key: 'B', ids: ['b1', 'b2', 'b3'] },
          ],
          parentOf: (id) => parent[id],
          bandOf: new Map(Object.keys(values).map((id) => [id, id === 'a2' ? 1 : 0])),
        },
        values,
      ),
    );
    // a1: parent X fifth 0, other group B = 1, 2, 3 → reference 2, difference 8. c* are not in a group: ignored.
    expect(r.places.get('a1')?.difference).toBe(8);
    // a2 is alone in its fifth: no reference.
    expect(r.places.get('a2')?.difference).toBeNull();
    expect(r.places.has('c1')).toBe(false);
  });

  it('handles ties and negative differences, and counts places above', () => {
    const values = { a1: 5, a2: 5, b1: 5, b2: 5, b3: 5, b4: 9 };
    const r = matchNeighbours(
      input(
        {
          groups: [
            { key: 'A', ids: ['a1', 'a2'] },
            { key: 'B', ids: ['b1', 'b2', 'b3', 'b4'] },
          ],
        },
        values,
      ),
    );
    const a = r.groups[0];
    expect([a.median, a.above, a.aboveShare]).toEqual([0, 0, 0]);
    const b = r.groups[1];
    // b* have only the two a-places as references: too few.
    expect(b.n).toBe(0);
    const low = matchNeighbours(
      input(
        {
          groups: [
            { key: 'A', ids: ['a1'] },
            { key: 'B', ids: ['b1', 'b2', 'b3'] },
          ],
        },
        { a1: 1, b1: 4, b2: 6, b3: 8 },
      ),
    );
    expect(low.groups[0].median).toBe(-5);
    expect(low.groups[0].above).toBe(0);
  });

  it('counts, per group, the parents where its median difference is positive (at least 3 places each)', () => {
    const values: Record<string, number> = {};
    const parent: Record<string, string> = {};
    const a: string[] = [];
    const b: string[] = [];
    // Parent P1: A = 10,11,12 above B = 1,2,3. Parent P2: A = 1,2,3 below B = 10,11,12. Parent P3: only two A.
    ['P1', 'P2'].forEach((p, k) => {
      [0, 1, 2].forEach((i) => {
        values[`a${p}${i}`] = k === 0 ? 10 + i : 1 + i;
        values[`b${p}${i}`] = k === 0 ? 1 + i : 10 + i;
        parent[`a${p}${i}`] = p;
        parent[`b${p}${i}`] = p;
        a.push(`a${p}${i}`);
        b.push(`b${p}${i}`);
      });
    });
    ['x0', 'x1'].forEach((id) => {
      values[id] = 50;
      parent[id] = 'P3';
      a.push(id);
    });
    const r = matchNeighbours(
      input(
        {
          groups: [
            { key: 'A', ids: a },
            { key: 'B', ids: b },
          ],
          parentOf: (id) => parent[id],
        },
        values,
      ),
    );
    expect(r.groups[0].parents).toBe(2); // P3's two places have no reference (no B there) and are not counted
    expect(r.groups[0].higherParents).toBe(1);
    expect(r.groups[1].higherParents).toBe(1);
    expect(r.groups[0].without).toBe(2);
    expect(r.byParent).toBe(true);
  });

  it('counts places without a fifth, ignores places without a value and says when there are no parents', () => {
    const values = { a1: 3, b1: 1, b2: 2, b3: 3, z: 9 };
    const r = matchNeighbours({
      groups: [
        { key: 'A', ids: ['a1', 'z', 'nothing'] },
        { key: 'B', ids: ['b1', 'b2', 'b3'] },
      ],
      value: (id) => (id in values ? values[id as keyof typeof values] : undefined),
      parentOf: () => null,
      bandOf: bands(['a1', 'b1', 'b2', 'b3']),
    });
    expect(r.noBand).toBe(1); // z has a value and no fifth
    expect(r.byParent).toBe(false);
    expect(r.groups[0].places).toBe(2);
    expect(r.groups[0].n).toBe(1);
    expect(r.groups[0].median).toBe(1); // 3 − median(1,2,3)
  });

  it('gives a group of one place its single difference', () => {
    const r = matchNeighbours(
      input(
        {
          groups: [
            { key: 'A', ids: ['a'] },
            { key: 'B', ids: ['b1', 'b2', 'b3'] },
          ],
        },
        { a: 7, b1: 7, b2: 7, b3: 7 },
      ),
    );
    expect(r.groups[0]).toMatchObject({ n: 1, median: 0, aboveShare: 0, parents: 0 });
  });
});
