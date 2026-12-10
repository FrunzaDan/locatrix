import { Changelog, ChangelogEntry } from '../../../interfaces/changelog';
import { testDataset } from '../../../testing/fake-data-source';
import { changedSince } from './my-places-changes';

const entry = (over: Partial<ChangelogEntry>): ChangelogEntry => ({
  date: '2026-02-01',
  kind: 'dataset',
  id: 'a',
  change: 'changed',
  version: 'v',
  ...over,
});
const changelog = (...entries: ChangelogEntry[]): Changelog => ({ schemaVersion: 4, entries });
const datasets = new Map([
  ['a', testDataset({ id: 'a', title: 'A', geoLevels: ['country', 'nuts3'] })],
  ['b', testDataset({ id: 'b', title: 'B', geoLevels: ['lau'] })],
]);
const lookup = (id: string) => datasets.get(id);

describe('changedSince', () => {
  it('lists datasets changed after the stamp that have values at the level, once each', () => {
    const log = changelog(
      entry({ id: 'a', date: '2026-03-01' }),
      entry({ id: 'a', date: '2026-02-01', change: 'added' }),
      entry({ id: 'b' }),
    );
    expect(changedSince(log, '2026-01-01', 'nuts3', lookup)).toEqual([{ id: 'a', title: 'A' }]);
    expect(changedSince(log, '2026-01-01', 'lau', lookup)).toEqual([{ id: 'b', title: 'B' }]);
  });

  it('leaves out changes on or before the stamp, removals, overlays and unknown datasets', () => {
    const log = changelog(
      entry({ id: 'a', date: '2026-02-01' }),
      entry({ id: 'a', date: '2026-05-01', change: 'removed' }),
      entry({ id: 'a', date: '2026-05-01', kind: 'overlay' }),
      entry({ id: 'gone', date: '2026-05-01' }),
    );
    expect(changedSince(log, '2026-02-01', 'nuts3', lookup)).toEqual([]);
  });

  it('is empty without a changelog or a level', () => {
    expect(changedSince(undefined, '2026-01-01', 'nuts3', lookup)).toEqual([]);
    expect(changedSince(changelog(entry({})), '2026-01-01', undefined, lookup)).toEqual([]);
  });
});
