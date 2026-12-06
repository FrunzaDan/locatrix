import { BuildReport } from '../../interfaces/build-report';
import { Changelog, ChangelogKinds } from '../../interfaces/changelog';

/**
 * What a recent change says, in the card's words: `added`, `changed` (a new version), `removed`, or `current` (a
 * version published on that date, from a seeded changelog entry or, without a changelog, from the version itself).
 */
export type RecentChangeKind = 'added' | 'changed' | 'removed' | 'current';

export interface RecentChange {
  readonly kind: ChangelogKinds;
  readonly id: string;
  /** The catalog's title; the id for an entry the catalog no longer has (removed). */
  readonly title: string;
  readonly change: RecentChangeKind;
  /** `yyyy-MM-dd`. */
  readonly date: string;
  /** Values (datasets) or features (overlays) in the version, when known. */
  readonly count?: number;
  /** The same count in the version it replaced (changed only). */
  readonly previousCount?: number;
  /** Whether the catalog has it, so it can be opened. */
  readonly listed: boolean;
}

interface Listed {
  readonly id: string;
  readonly title: string;
  readonly version: string;
}

/** A version's date (ADR-0009: `yyyyMMdd-<hash>`) as `yyyy-MM-dd`; null when it does not start with a valid date. */
export function versionDate(version: string | null | undefined): string | null {
  const match = /^(\d{4})(\d{2})(\d{2})-/.exec(version ?? '');
  if (!match) {
    return null;
  }
  const [, y, m, d] = match;
  const date = new Date(Date.UTC(Number(y), Number(m) - 1, Number(d)));
  return date.getUTCMonth() === Number(m) - 1 && date.getUTCDate() === Number(d)
    ? `${y}-${m}-${d}`
    : null;
}

/** Step id → when `build --changed` last checked its sources (ADR-0034 `freshness.checkedAt`); steps never checked are absent. */
export function lastChecks(report: BuildReport | null | undefined): ReadonlyMap<string, string> {
  return new Map(
    (report?.steps ?? []).flatMap((s) =>
      s.freshness?.checkedAt ? [[s.id, s.freshness.checkedAt] as const] : [],
    ),
  );
}

/**
 * The newest changes, each dataset or overlay once (its newest entry), newest first. With a changelog (and at least
 * one entry), its entries; without one, every listed dataset and overlay at its version's date, as `current`.
 * Entries for another country's ids are left out: only removals are shown without a catalog entry.
 */
export function recentChanges(
  datasets: readonly Listed[],
  overlays: readonly Listed[],
  changelog: Changelog | null | undefined,
  limit: number,
): RecentChange[] {
  const listed = new Map<string, Listed>([
    ...datasets.map((d) => [`dataset/${d.id}`, d] as const),
    ...overlays.map((o) => [`overlay/${o.id}`, o] as const),
  ]);
  if (changelog?.entries.length) {
    const seen = new Set<string>();
    const changes: RecentChange[] = [];
    for (const e of changelog.entries) {
      const key = `${e.kind}/${e.id}`;
      const item = listed.get(key);
      if (seen.has(key) || (!item && e.change !== 'removed')) {
        continue;
      }
      seen.add(key);
      const count = e.kind === 'dataset' ? e.observationCount : e.featureCount;
      const previousCount =
        e.kind === 'dataset' ? e.previousObservationCount : e.previousFeatureCount;
      changes.push({
        kind: e.kind,
        id: e.id,
        title: item?.title ?? e.id,
        change: e.seeded ? 'current' : e.change,
        date: e.date,
        ...(count === undefined ? {} : { count }),
        ...(e.change === 'changed' && previousCount !== undefined ? { previousCount } : {}),
        listed: !!item && e.change !== 'removed',
      });
    }
    return [...changes].sort((a, b) => b.date.localeCompare(a.date)).slice(0, limit);
  }

  const fromVersions: RecentChange[] = [];
  for (const [key, item] of listed) {
    const date = versionDate(item.version);
    if (date) {
      fromVersions.push({
        kind: key.startsWith('dataset/') ? 'dataset' : 'overlay',
        id: item.id,
        title: item.title,
        change: 'current',
        date,
        listed: true,
      });
    }
  }
  return fromVersions
    .sort((a, b) => b.date.localeCompare(a.date) || a.title.localeCompare(b.title))
    .slice(0, limit);
}
