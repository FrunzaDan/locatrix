import { legendLabels } from './legend-labels';

describe('legendLabels', () => {
  const heading = 'Firms removed (ONRC)';

  it('drops the heading prefix every label shares', () => {
    expect(legendLabels([`${heading}: companies`, `${heading}: sole traders`], heading)).toEqual([
      'companies',
      'sole traders',
    ]);
  });

  it('drops a shared start ending in a colon when the heading differs', () => {
    expect(legendLabels(['A: x', 'A: y'], 'Other')).toEqual(['x', 'y']);
  });

  it('leaves labels without a common prefix unchanged', () => {
    expect(legendLabels(['Romanian', 'Hungarian'], 'Ethnicity')).toEqual(['Romanian', 'Hungarian']);
  });

  it('leaves labels unchanged when one does not share it or would become empty', () => {
    expect(legendLabels(['A: x', 'B: y'], 'A')).toEqual(['A: x', 'B: y']);
    expect(legendLabels(['A: ', 'A: y'], 'A')).toEqual(['A: ', 'A: y']);
  });

  it('handles no labels', () => {
    expect(legendLabels([], 'A')).toEqual([]);
  });
});
