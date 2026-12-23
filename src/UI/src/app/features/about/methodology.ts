import {
  CatalogDetails,
  CatalogEntryDetails,
  DatasetInfo,
  DatasetStatus,
  IndicatorDefinition,
  IndicatorDirection,
  Licence,
  OverlayInfo,
  SourceInfo,
} from '../../interfaces/catalog';
import { GeoLevel } from '../../interfaces/geography';

/**
 * What the About and methodology page lists, read from the catalog only (roadmap D9): flags, indicators with a
 * direction, computed indicators with their formula, levels computed from smaller areas, own licences, privacy notes.
 * Pure functions over the catalog's datasets, overlays and sources; nothing here names a country, a source or a code.
 */

/** A dataset in a list: id and title, for a link to its page. */
export interface DatasetRef {
  readonly id: string;
  readonly title: string;
}

/** One flag code as the datasets that use it describe it. */
export interface FlagSummary {
  readonly code: string;
  /** The source's labels for the code, each once, in dataset order; empty when no source described it. */
  readonly labels: readonly string[];
  /** Published values carrying the code, over every dataset. */
  readonly count: number;
  /** True when any dataset's flag marks a break in the time series (ADR-0009 amendment). */
  readonly seriesBreak: boolean;
  /** True when any dataset's flag marks a coverage gap (ADR-0027). */
  readonly coverageGap: boolean;
  /** True when any dataset's flag marks a small group (ADR-0103). */
  readonly smallGroup: boolean;
  readonly datasets: readonly DatasetRef[];
}

/** Every distinct flag code of the datasets: coverage gaps first, then breaks in series, then by code. */
export function collectFlags(datasets: readonly DatasetInfo[]): FlagSummary[] {
  const byCode = new Map<
    string,
    {
      labels: string[];
      count: number;
      seriesBreak: boolean;
      coverageGap: boolean;
      smallGroup: boolean;
      datasets: DatasetRef[];
    }
  >();
  for (const d of datasets) {
    for (const f of d.flags ?? []) {
      const entry = byCode.get(f.code) ?? {
        labels: [],
        count: 0,
        seriesBreak: false,
        coverageGap: false,
        smallGroup: false,
        datasets: [],
      };
      if (f.label && !entry.labels.includes(f.label)) {
        entry.labels.push(f.label);
      }
      entry.count += f.count;
      entry.seriesBreak ||= !!f.seriesBreak;
      entry.coverageGap ||= !!f.coverageGap;
      entry.smallGroup ||= !!f.smallGroup;
      if (!entry.datasets.some((r) => r.id === d.id)) {
        entry.datasets.push({ id: d.id, title: d.title });
      }
      byCode.set(f.code, entry);
    }
  }
  const rank = (f: FlagSummary): number => (f.coverageGap ? 0 : f.seriesBreak ? 1 : 2);
  return [...byCode]
    .map(([code, e]) => ({ code, ...e }))
    .sort((a, b) => rank(a) - rank(b) || a.code.localeCompare(b.code));
}

/** A dataset's indicators that pass a test, kept with their dataset. */
export interface DatasetIndicators<T> {
  readonly dataset: DatasetRef;
  readonly indicators: readonly T[];
}

/** An indicator with the side of a reference that is better (ADR-0015). */
export interface DirectedIndicator {
  readonly id: string;
  readonly name: string;
  readonly direction: IndicatorDirection;
}

/** Indicators with a better/worse direction, grouped by dataset in catalog order; datasets without one are left out. */
export function directedIndicators(
  datasets: readonly DatasetInfo[],
): DatasetIndicators<DirectedIndicator>[] {
  return grouped(datasets, (i) =>
    i.direction ? { id: i.id, name: i.name, direction: i.direction } : null,
  );
}

/** An indicator the pipeline computes from other values (a ratio, ADR-0012), with its formula in words. */
export interface ComputedIndicator {
  readonly id: string;
  readonly name: string;
  readonly formula: string;
}

/** Indicators with a `formula`, grouped by dataset in catalog order. */
export function computedIndicators(
  datasets: readonly DatasetInfo[],
): DatasetIndicators<ComputedIndicator>[] {
  return grouped(datasets, (i) =>
    i.formula ? { id: i.id, name: i.name, formula: i.formula } : null,
  );
}

function grouped<T>(
  datasets: readonly DatasetInfo[],
  pick: (indicator: IndicatorDefinition) => T | null,
): DatasetIndicators<T>[] {
  return datasets.flatMap((d) => {
    const indicators = d.indicators.map(pick).filter((x): x is T => x !== null);
    return indicators.length > 0 ? [{ dataset: { id: d.id, title: d.title }, indicators }] : [];
  });
}

/** How many indicators have values at a level computed from smaller areas rather than published by the source. */
export interface DerivedLevelCount {
  readonly level: GeoLevel;
  /** Totals: sums of the smaller areas. */
  readonly sums: number;
  /** Rates and shares: worked out again from the sums of their parts. */
  readonly rates: number;
}

/** Per level in `levels` order (the catalog's, coarse first), the indicators with `derivedLevels` at it; empty levels left out. */
export function derivedLevelCounts(
  datasets: readonly DatasetInfo[],
  levels: readonly GeoLevel[],
): DerivedLevelCount[] {
  return levels.flatMap((level) => {
    let sums = 0;
    let rates = 0;
    for (const i of datasets.flatMap((d) => d.indicators)) {
      if (i.derivedLevels.includes(level)) {
        if (i.aggregation === 'sum') {
          sums++;
        } else {
          rates++;
        }
      }
    }
    return sums + rates > 0 ? [{ level, sums, rates }] : [];
  });
}

/** A licence that datasets or overlays carry as their own (ODbL for share-alike sources, ADR-0018). */
export interface OwnLicence {
  readonly licence: Licence;
  readonly datasets: readonly DatasetRef[];
  readonly overlays: readonly DatasetRef[];
}

/** Each own licence once (by id, catalog order) with the datasets and overlays under it. */
export function ownLicences(
  datasets: readonly DatasetInfo[],
  overlays: readonly OverlayInfo[],
): OwnLicence[] {
  const byId = new Map<
    string,
    { licence: Licence; datasets: DatasetRef[]; overlays: DatasetRef[] }
  >();
  const add = (licence: Licence | undefined, ref: DatasetRef, kind: 'datasets' | 'overlays') => {
    if (!licence) {
      return;
    }
    const entry = byId.get(licence.id) ?? { licence, datasets: [], overlays: [] };
    entry[kind].push(ref);
    byId.set(licence.id, entry);
  };
  datasets.forEach((d) => add(d.licence, { id: d.id, title: d.title }, 'datasets'));
  overlays.forEach((o) => add(o.licence, { id: o.id, title: o.title }, 'overlays'));
  return [...byId.values()];
}

/** A source with how many datasets and overlays name it. */
export interface SourceUse {
  readonly source: SourceInfo;
  readonly datasets: number;
  readonly overlays: number;
}

/** Every source in catalog order with its use count (boundary-only sources have 0 and are still listed). */
export function sourceUses(
  sources: readonly SourceInfo[],
  datasets: readonly DatasetInfo[],
  overlays: readonly OverlayInfo[],
): SourceUse[] {
  return sources.map((source) => ({
    source,
    datasets: datasets.filter((d) => d.sourceIds.includes(source.id)).length,
    overlays: overlays.filter((o) => o.sourceIds.includes(source.id)).length,
  }));
}

/** A dataset or overlay with the notes of its provenance that state values withheld for privacy or confidentiality. */
export interface PrivacyNote {
  readonly item: DatasetRef;
  readonly kind: 'dataset' | 'overlay';
  readonly notes: readonly string[];
}

/**
 * Provenance notes that contain any of `terms` (case-insensitive), as published: the catalog has no field for
 * suppression, so the page quotes the notes that say it in words. The notes are in the catalog's details (ADR-0044).
 * `terms` come from the page in every language the notes may be in (a note without a translation stays in English).
 */
export function privacyNotes(
  datasets: readonly DatasetInfo[],
  overlays: readonly OverlayInfo[],
  details: Pick<CatalogDetails, 'datasets' | 'overlays'>,
  terms: readonly string[],
): PrivacyNote[] {
  const notesOf = (entries: readonly CatalogEntryDetails[]) =>
    new Map(entries.map((e) => [e.id, e.notes] as const));
  const notes = { dataset: notesOf(details.datasets), overlay: notesOf(details.overlays) };
  const needles = terms.map((t) => t.trim().toLocaleLowerCase()).filter(Boolean);
  const matching = (notes: readonly string[]) => [
    ...new Set(notes.filter((n) => needles.some((t) => n.toLocaleLowerCase().includes(t)))),
  ];
  const of = (
    items: readonly (DatasetInfo | OverlayInfo)[],
    kind: PrivacyNote['kind'],
  ): PrivacyNote[] =>
    items.flatMap((i) => {
      const found = matching(notes[kind].get(i.id) ?? []);
      return found.length > 0 ? [{ item: { id: i.id, title: i.title }, kind, notes: found }] : [];
    });
  return [...of(datasets, 'dataset'), ...of(overlays, 'overlay')];
}

/** How many datasets and overlays have each status (published, partial, stale), in that order; absent ones left out. */
export function statusCounts(
  items: readonly { readonly status: DatasetStatus }[],
): { readonly status: DatasetStatus; readonly count: number }[] {
  const order: readonly DatasetStatus[] = ['published', 'partial', 'stale', 'failed'];
  return order
    .map((status) => ({ status, count: items.filter((i) => i.status === status).length }))
    .filter((s) => s.count > 0);
}
