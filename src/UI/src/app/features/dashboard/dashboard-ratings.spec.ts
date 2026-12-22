import { changeRating } from './dashboard-ratings';

describe('changeRating', () => {
  const above = { text: 'Higher than the average', icon: 'arrow_upward' as const, color: 'x' };

  it('points the arrow the way the value went, whatever the average change', () => {
    expect(changeRating(-0.5, above, true)).toEqual({
      text: 'Went down. Higher than the average',
      icon: 'arrow_downward',
      color: 'x',
    });
    expect(changeRating(2, above, true).icon).toBe('arrow_upward');
    // Written "0.0 %": no arrow.
    expect(changeRating(-0.03, above, true).icon).toBeNull();
  });

  it('keeps the thumbs of an indicator with a better side', () => {
    const better = { text: 'Better than the average', icon: 'thumb_up' as const };
    expect(changeRating(-0.5, better, false)).toBe(better);
  });
});
