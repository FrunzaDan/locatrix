import { rankText, rankTooltip, rankWording } from './standouts-texts';

describe('stand-out rank wording', () => {
  it('says the share of places done better than, flipped when lower is better', () => {
    expect(rankText(80, 'higher-is-better')).toBe('80');
    expect(rankText(80, 'lower-is-better')).toBe('20');
    expect(rankWording('higher-is-better').rankLabel).toContain('Ranks above');
    expect(rankTooltip(80, 60, 'lower-is-better')).toBe(
      'Ranks above 20 % of places; expected 40 %',
    );
  });

  it('keeps the value percentile, with no better side, when there is no direction', () => {
    expect(rankText(80, undefined)).toBe('80.0');
    expect(rankWording(undefined).rankLabel).toBe('Value percentile (0 = lowest)');
    expect(rankTooltip(80, 60, undefined)).toBe(
      'Value percentile 80.0 (0 = lowest); expected 60.0',
    );
  });
});
