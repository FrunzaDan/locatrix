import { describe, expect, it } from 'vitest';
import { axisNoteLines } from './axis-notes';

const join = (names: readonly string[]) => names.join(' and ');

describe('axisNoteLines', () => {
  it('says nothing for plain indicators', () => {
    expect(
      axisNoteLines(
        [
          { name: 'X', indicator: {} },
          { name: 'Y', indicator: null },
        ],
        join,
      ),
    ).toEqual([]);
  });

  it('says each note once with the axes it belongs to, in axis order', () => {
    const justice = { sensitivity: 'justice' as const };
    const lines = axisNoteLines(
      [
        { name: 'X', indicator: justice },
        { name: 'Y', indicator: { moneyBasis: 'paid' as const } },
        { name: 'Z', indicator: justice },
      ],
      join,
    );
    expect(lines).toEqual([
      'X and Z: Counts recorded by the police and courts measure their activity, not how much crime there is. Not ranked.',
      'X and Z: An indictment is not a conviction.',
      'Y: Paid in the period',
      "Y: A programme's money is not a measure of need or of wrongdoing.",
    ]);
  });

  it('labels a modelled axis with its scenario', () => {
    expect(
      axisNoteLines(
        [
          { name: 'X', indicator: { kind: 'modelled', scenario: 'RCP4.5' } },
          { name: 'Y', indicator: { kind: 'observed' } },
        ],
        join,
      ),
    ).toEqual(['X: Modelled (RCP4.5)']);
  });

  it('names an axis once when two axes show the same indicator', () => {
    const civic = { sensitivity: 'civic' as const };
    expect(
      axisNoteLines(
        [
          { name: 'X', indicator: civic },
          { name: 'X', indicator: civic },
        ],
        join,
      ),
    ).toEqual(['X: An election result; shown in neutral colours, not ranked.']);
  });
});
