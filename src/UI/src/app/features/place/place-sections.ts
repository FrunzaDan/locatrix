import { CategoryInfo, DatasetInfo, IndicatorDefinition } from '../../interfaces/catalog';
import { CheckFinding, CheckTests, ChecksArtifact } from '../../interfaces/checks';
import { GeoLevel } from '../../interfaces/geography';
import { PlaceArtifact } from '../../interfaces/place';
import { partsOf, traitNotes } from '../../shared/indicators/indicator-traits';
import { PlaceDatasetGroup, PlaceIndicatorRow, placeCategories } from './place-file';

/**
 * The place page's sections (ADR-0047, ADR-0048): one section per top-level category in the catalog's order, a
 * sub-heading per child category, each left out when it has no value; parts of a whole gathered into one full bar;
 * the caveat notes of sensitive and money indicators once per section; values of an ancestor (the county on a
 * municipality's page) for datasets not published at the page's level, always marked as the ancestor's. Values are
 * taken from the place files as published; nothing is estimated.
 */

/** A place higher up whose file supplies values the page's level does not have (the county of a municipality). */
export interface AncestorPlace {
  readonly id: string;
  readonly name: string;
  readonly level: GeoLevel;
}

/** One part of a full bar with the value it has in the bar's period; null when the file has none. */
export interface CompositionPartValue {
  readonly indicator: IndicatorDefinition;
  readonly value: number | null;
}

/**
 * The parts of one total (`partOf`, ADR-0048) in one period: every part the catalog lists (the source's "other" and
 * "not declared" included), in catalog order, so none is singled out or left out.
 */
export interface PlaceComposition {
  /** The total indicator's id; the parts point to it. */
  readonly totalId: string;
  /** The total indicator; null when the dataset does not list it. */
  readonly total: IndicatorDefinition | null;
  /** The total's value in `period`; null when the file has none. */
  readonly totalValue: number | null;
  /** The total's latest period, else the latest period of any part; null when no part has a value. */
  readonly period: string | null;
  readonly parts: readonly CompositionPartValue[];
}

/** A dataset as a section shows it: table rows (no parts), full bars, and whose values they are. */
export interface SectionDataset {
  readonly dataset: DatasetInfo;
  /** Rows of the table: every indicator with a value that is not a part of a total. */
  readonly rows: readonly PlaceIndicatorRow[];
  readonly compositions: readonly PlaceComposition[];
  /** The ancestor whose values these are; null when they are the place's own. */
  readonly from: AncestorPlace | null;
}

export interface PlaceSubsection {
  /** A child category's id. */
  readonly id: string;
  readonly datasets: readonly SectionDataset[];
}

export interface PlaceSection {
  /** A top-level category's id. */
  readonly id: string;
  /** Datasets of the top-level category itself, the place's own first. */
  readonly datasets: readonly SectionDataset[];
  /** Child categories with values, in catalog order. */
  readonly children: readonly PlaceSubsection[];
  /** Each distinct sensitivity note and money-basis caveat of the section's indicators, once, in page order. */
  readonly notes: readonly string[];
}

export interface PlaceSectionsInput {
  /** The place's own file. */
  readonly file: Pick<PlaceArtifact, 'datasets'>;
  /** The page's level: datasets published at it are never taken from an ancestor. */
  readonly level: GeoLevel;
  /** Ancestors' files, nearest first (`ancestorsToLoad`). */
  readonly ancestors?: readonly {
    readonly place: AncestorPlace;
    readonly file: Pick<PlaceArtifact, 'datasets'>;
  }[];
  /** The catalog's datasets, in catalog order. */
  readonly datasets: readonly DatasetInfo[];
  /** The catalog's categories, in catalog order (ADR-0047 `parent`). */
  readonly categories: readonly CategoryInfo[];
}

/**
 * The ancestors (nearest first) whose files the page needs: those at a level where a dataset is published that is not
 * published at the page's level. `chain` is the place's ancestors, nearest first, without the country (the country's
 * values are the reference every value is compared with, and have their own page).
 */
export function ancestorsToLoad<T extends { readonly level: GeoLevel }>(
  level: GeoLevel,
  chain: readonly T[],
  datasets: readonly Pick<DatasetInfo, 'geoLevels'>[],
): T[] {
  const elsewhere = datasets.filter((d) => !d.geoLevels.includes(level));
  return chain.filter(
    (a) => a.level !== level && elsewhere.some((d) => d.geoLevels.includes(a.level)),
  );
}

/** The place page's sections, see the file's comment. */
export function placeSections(input: PlaceSectionsInput): PlaceSection[] {
  const own = groups(input.file, input.datasets).map((g) => sectionDataset(g, null));
  const seen = new Set(own.map((d) => d.dataset.id));
  const borrowed: SectionDataset[] = [];
  for (const ancestor of input.ancestors ?? []) {
    for (const group of groups(ancestor.file, input.datasets)) {
      const id = group.dataset.id;
      if (!seen.has(id) && !group.dataset.geoLevels.includes(input.level)) {
        seen.add(id);
        borrowed.push(sectionDataset(group, ancestor.place));
      }
    }
  }
  const datasets = [...own, ...borrowed];

  const byId = new Map(input.categories.map((c) => [c.id, c] as const));
  const order = input.categories.map((c) => c.id);
  // A category whose parent the catalog does not list (or a parent that has one itself) stands on its own.
  const topOf = (id: string): string => {
    const parent = byId.get(id)?.parent;
    return parent && byId.has(parent) && !byId.get(parent)?.parent ? parent : id;
  };
  const rank = (id: string): number => {
    const i = order.indexOf(id);
    return i < 0 ? order.length : i;
  };
  const byCategory = new Map<string, SectionDataset[]>();
  for (const d of datasets) {
    byCategory.set(d.dataset.category, [...(byCategory.get(d.dataset.category) ?? []), d]);
  }
  const tops = [...new Set([...byCategory.keys()].map(topOf))].sort(
    (a, b) => rank(a) - rank(b) || a.localeCompare(b),
  );
  return tops.map((top) => {
    const children = [...byCategory.keys()]
      .filter((id) => id !== top && topOf(id) === top)
      .sort((a, b) => rank(a) - rank(b) || a.localeCompare(b))
      .map((id) => ({ id, datasets: byCategory.get(id)! }));
    const direct = byCategory.get(top) ?? [];
    const all = [...direct, ...children.flatMap((c) => c.datasets)];
    return { id: top, datasets: direct, children, notes: sectionNotes(all) };
  });
}

/** The file's datasets joined to the catalog, in catalog order. */
function groups(
  file: Pick<PlaceArtifact, 'datasets'>,
  datasets: readonly DatasetInfo[],
): PlaceDatasetGroup[] {
  return placeCategories(file, datasets, [])
    .flatMap((c) => c.datasets)
    .sort((a, b) => datasets.indexOf(a.dataset) - datasets.indexOf(b.dataset));
}

function sectionDataset(group: PlaceDatasetGroup, from: AncestorPlace | null): SectionDataset {
  const { dataset, entry, rows } = group;
  const parts = new Set(rows.filter((r) => r.indicator.partOf).map((r) => r.indicator.id));
  const totals = [
    ...new Set(rows.flatMap((r) => (r.indicator.partOf ? [r.indicator.partOf] : []))),
  ];
  const compositions = totals.map((totalId): PlaceComposition => {
    const total = dataset.indicators.find((i) => i.id === totalId) ?? null;
    const totalRow = rows.find((r) => r.indicator.id === totalId);
    const partRows = rows.filter((r) => r.indicator.partOf === totalId);
    const period =
      totalRow?.entry.latest?.period ??
      partRows
        .flatMap((r) => (r.entry.latest ? [r.entry.latest.period] : []))
        .sort((a, b) => a.localeCompare(b))
        .at(-1) ??
      null;
    const at = (id: string): number | null => {
      const values = entry.indicators.find((i) => i.id === id)?.values;
      const index = period === null ? -1 : entry.periods.indexOf(period);
      return index < 0 ? null : (values?.[index] ?? null);
    };
    return {
      totalId,
      total,
      totalValue: at(totalId),
      period,
      parts: partsOf(dataset.indicators, totalId).map((indicator) => ({
        indicator,
        value: at(indicator.id),
      })),
    };
  });
  return {
    dataset,
    rows: rows.filter((r) => !parts.has(r.indicator.id)),
    compositions,
    from,
  };
}

/** Each distinct note of the datasets' indicators with a value, in page order. */
function sectionNotes(datasets: readonly SectionDataset[]): string[] {
  const indicators = datasets.flatMap((d) => [
    ...d.rows.map((r) => r.indicator),
    ...d.compositions.flatMap((c) => [
      ...(c.total ? [c.total] : []),
      ...c.parts.map((p) => p.indicator),
    ]),
  ]);
  const notes = indicators.flatMap((i) => traitNotes(i));
  return [...new Set(notes)];
}

/** Every row of the sections, in page order: tables only (parts are in their bars). */
export function sectionRows(sections: readonly PlaceSection[]): PlaceIndicatorRow[] {
  return sectionDatasets(sections).flatMap((d) => d.rows);
}

/** Every dataset of the sections, in page order. */
export function sectionDatasets(sections: readonly PlaceSection[]): SectionDataset[] {
  return sections.flatMap((s) => [...s.datasets, ...s.children.flatMap((c) => c.datasets)]);
}

/** A two-source check (ADR-0042) that lists the place: each side's value here and the tests that list it. */
export interface PlaceCheck {
  readonly finding: CheckFinding;
  /** The first source's value here; null when it has none. */
  readonly a: number | null;
  readonly b: number | null;
  /** The tests that list the place, in the file's order. */
  readonly tests: readonly CheckTests[];
}

/**
 * The checks of the country at the place's level that list the place, in the file's order. A check lists only the
 * places where the sources disagree; a place where they agree has no finding.
 */
export function placeChecks(
  artifact: ChecksArtifact | undefined,
  countryCode: string,
  place: { readonly id: string; readonly level: GeoLevel },
): PlaceCheck[] {
  return (artifact?.findings ?? []).flatMap((finding) => {
    if (finding.countryCode !== countryCode || finding.level !== place.level) {
      return [];
    }
    const listed = finding.tests.filter((t) => t.places.some((p) => p.geoId === place.id));
    const found = listed[0]?.places.find((p) => p.geoId === place.id);
    return found
      ? [{ finding, a: found.a ?? null, b: found.b ?? null, tests: listed.map((t) => t.test) }]
      : [];
  });
}
