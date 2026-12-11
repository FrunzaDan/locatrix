import { referenceScale, ScaleReference } from '../../../shared/colour/color-scale';
import { dotGroups } from './correlation-dot-groups';

describe('dotGroups (hover wave, idea 2)', () => {
  const reference: ScaleReference = { value: 10, label: 'Romania', direction: 'higher-is-better' };
  const points = [
    { id: 'a', value: 2 },
    { id: 'b', value: 4 },
    { id: 'c', value: 16 },
    { id: 'd', value: 18 },
    { id: 'e', value: 20 },
    { id: 'f', value: Number.NaN },
  ];
  const scale = referenceScale(
    points.map((p) => p.value).filter((v) => Number.isFinite(v)),
    reference,
  );

  it('groups the dots by the side their colour says, better first, each with a swatch of its colours', () => {
    const groups = dotGroups(points, scale, reference);
    const better = groups.find((g) => g.verdict === 'better');
    const worse = groups.find((g) => g.verdict === 'worse');
    expect(groups[0].verdict).toBe('better');
    expect(better?.ids).toEqual(['c', 'd', 'e']);
    expect(worse?.ids).toEqual(['a', 'b']);
    // The swatch is the colour of a dot in the group, never one no dot has.
    expect(better && scale.colorFor(18)).toBe(better?.color);
    expect(better?.label).toContain('Romania');
  });

  it('leaves out empty sides and values that are not numbers', () => {
    const groups = dotGroups([{ id: 'c', value: 16 }], scale, reference);
    expect(groups.map((g) => g.verdict)).toEqual(['better']);
    expect(groups.flatMap((g) => g.ids)).not.toContain('f');
  });
});
