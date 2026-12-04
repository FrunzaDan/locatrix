import { newestDatasets } from './dashboard-newest';

describe('newestDatasets', () => {
  const list = [
    { id: 'a', title: 'Alpha', version: '20261101-aaaaaaaa' },
    { id: 'b', title: 'Beta', version: '20261204-bbbbbbbb' },
    { id: 'c', title: 'Gamma', version: '20261204-cccccccc' },
    { id: 'd', title: 'Delta', version: 'test' },
  ];

  it('sorts by version date, newest first, ties by title', () => {
    expect(newestDatasets(list, 10).map((d) => d.id)).toEqual(['b', 'c', 'a']);
  });

  it('leaves out versions without a date and applies the limit', () => {
    expect(newestDatasets(list, 2).map((d) => d.id)).toEqual(['b', 'c']);
    expect(newestDatasets(list, 10).some((d) => d.id === 'd')).toBe(false);
    expect(newestDatasets(list, 2)[0].date).toBe('2026-12-04');
  });
});
