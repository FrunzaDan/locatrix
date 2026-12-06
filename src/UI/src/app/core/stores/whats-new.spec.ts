import { Changelog } from '../../interfaces/changelog';
import { lastChecks, recentChanges, versionDate } from './whats-new';

const datasets = [
  { id: 'a', title: 'Alpha', version: '20261101-aaaaaaaa' },
  { id: 'b', title: 'Beta', version: '20261204-bbbbbbbb' },
];
const overlays = [{ id: 'o', title: 'Stations', version: '20261120-cccccccc' }];

describe('versionDate', () => {
  it('reads the yyyyMMdd prefix of a version', () => {
    expect(versionDate('20261204-0123abcd')).toBe('2026-12-04');
    expect(versionDate('20240229-0123abcd')).toBe('2024-02-29');
  });

  it('is null for a version without a valid date', () => {
    expect(versionDate('test')).toBeNull();
    expect(versionDate('20261304-0123abcd')).toBeNull();
    expect(versionDate('20230229-0123abcd')).toBeNull();
    expect(versionDate(undefined)).toBeNull();
  });
});

describe('lastChecks', () => {
  it('lists only the steps a --changed run checked', () => {
    const checks = lastChecks({
      generatedAt: '2026-12-04T10:00:00Z',
      steps: [step('a', { checkedAt: '2026-12-03T06:00:00Z' }), step('b')],
    });
    expect([...checks]).toEqual([['a', '2026-12-03T06:00:00Z']]);
    expect(lastChecks(undefined).size).toBe(0);
  });
});

describe('recentChanges', () => {
  it('shows the changelog newest first, each item once, with its counts', () => {
    const changelog: Changelog = {
      schemaVersion: 1,
      entries: [
        entry('2026-12-04', 'b', 'changed', { observationCount: 12, previousObservationCount: 10 }),
        entry('2026-12-03', 'gone', 'removed', { observationCount: 3 }),
        entry('2026-12-02', 'other-country', 'added'),
        entry('2026-12-01', 'b', 'added'),
        {
          ...entry('2026-11-20', 'o', 'added', { featureCount: 5 }),
          kind: 'overlay',
          seeded: true,
        },
      ],
    };

    const changes = recentChanges(datasets, overlays, changelog, 10);

    expect(changes.map((c) => [c.id, c.change, c.date, c.listed])).toEqual([
      ['b', 'changed', '2026-12-04', true],
      ['gone', 'removed', '2026-12-03', false],
      ['o', 'current', '2026-11-20', true],
    ]);
    expect(changes[0]).toMatchObject({ title: 'Beta', count: 12, previousCount: 10 });
    expect(changes[1].title).toBe('gone');
    expect(changes[2]).toMatchObject({ kind: 'overlay', count: 5 });
    expect(changes[2].previousCount).toBeUndefined();
  });

  it('falls back to the version dates without a changelog', () => {
    const changes = recentChanges(datasets, overlays, undefined, 2);
    expect(changes.map((c) => [c.id, c.kind, c.change, c.date])).toEqual([
      ['b', 'dataset', 'current', '2026-12-04'],
      ['o', 'overlay', 'current', '2026-11-20'],
    ]);
    expect(recentChanges(datasets, [], { schemaVersion: 1, entries: [] }, 1)[0].id).toBe('b');
  });
});

function step(id: string, freshness?: { checkedAt: string }) {
  return {
    id,
    kind: 'dataset',
    status: 'published',
    startedAt: '2026-12-04T10:00:00Z',
    durationMs: 1,
    rowsRead: 1,
    rowsPublished: 1,
    issues: [],
    ...(freshness
      ? {
          freshness: {
            checkedAt: freshness.checkedAt,
            changed: 'no' as const,
            ran: false,
            reason: 'unchanged',
            sources: [],
          },
        }
      : {}),
  };
}

function entry(
  date: string,
  id: string,
  change: 'added' | 'changed' | 'removed',
  extra: Partial<Changelog['entries'][number]> = {},
): Changelog['entries'][number] {
  return {
    date,
    kind: 'dataset',
    id,
    change,
    version: `${date.replaceAll('-', '')}-01234567`,
    ...extra,
  };
}
