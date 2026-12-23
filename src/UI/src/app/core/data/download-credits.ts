import {
  ArtifactCredits,
  DatasetInfo,
  Licence,
  LicenceRef,
  OverlayInfo,
  SourceInfo,
} from '../../interfaces/catalog';
import { GeoLevel } from '../../interfaces/geography';
import { modelledNote } from './indicator-kind';
import { SOURCE_LANGUAGE, appLanguage } from '../i18n/locale';

/**
 * What every download must carry (licence duties: CC BY 4.0 3(a), OGL-ROU-1.0 C1, ODbL 4.2/4.3; ADR-0018,
 * Documentation/Research/06): for each dataset, overlay or boundary layer in the file its sources, their required
 * attribution and licence, the artifact's own licence when it has one (it replaces the sources' licences for that
 * data, e.g. ODbL for OpenStreetMap; ratios carry it too), which values the app computed, and the data disclaimer.
 *
 * CSV: the table comes first, so spreadsheet tools and `read_csv` find the header on line 1, and the credits follow
 * as note rows `#,<text>` (`toCsv`; dropped by `comment='#'` in pandas, `comment.char='#'` in R).
 * JSON/GeoJSON: top-level members `attribution`, `licence`, `sources`, `contents`, `disclaimer` (RFC 7946 §6.1
 * allows foreign members).
 */
export interface CreditPart {
  /** `geography`: the places' centres distances are measured from (ADR-0105). */
  readonly kind: 'dataset' | 'overlay' | 'boundaries' | 'geography';
  readonly id: string;
  readonly title: string;
  /** The artifact's own licence (ADR-0018); absent when each source's licence applies. */
  readonly licence?: Licence;
  readonly sources: readonly SourceInfo[];
  /** Plain-words notes on the values the app computed (formulas, sums of smaller areas). */
  readonly computed: readonly string[];
  /** Notes on indicators whose values come from a model ("Modelled (RCP4.5)", ADR-0041); absent when none. */
  readonly modelled?: readonly string[];
}

export interface Credits {
  readonly parts: readonly CreditPart[];
  readonly disclaimer: string;
}

export interface DatasetCreditOptions {
  readonly appName: string;
  /** Only these indicators are in the file (default: all of the dataset's). */
  readonly indicatorIds?: readonly string[];
  /** Only values at these levels are in the file (default: all). */
  readonly levels?: readonly GeoLevel[];
  /** Level id → its name in the catalog ("County"). */
  readonly levelName?: (level: GeoLevel) => string;
}

/**
 * The disclaimer shown under the sources (Datasets pages) and written into every download, in the page's language
 * (ADR-0026; like the other note texts here, while CSV column names and JSON member names stay English).
 */
export function dataDisclaimer(appName: string): string {
  return $localize`:Disclaimer under the sources and in every download; APP is the app's name@@core.credits.disclaimer:${appName}:app: is not affiliated with or endorsed by the data publishers. Data are provided as is by their publishers, without warranty; values computed by ${appName}:app: are marked as such.`;
}

export function datasetCredit(
  dataset: DatasetInfo,
  sources: readonly SourceInfo[],
  options: DatasetCreditOptions,
): CreditPart {
  const { appName, indicatorIds, levels } = options;
  const levelName = options.levelName ?? ((l: GeoLevel) => l);
  const computed = dataset.indicators
    .filter((i) => !indicatorIds || indicatorIds.includes(i.id))
    .flatMap((i) => {
      if (i.formula) {
        return [
          $localize`:Download note on an indicator the app computes with a formula@@core.credits.computedFormula:${i.name}:indicator:: computed by ${appName}:app:: ${i.formula}:formula:`,
        ];
      }
      const derived = i.derivedLevels.filter((l) => !levels || levels.includes(l));
      if (derived.length === 0) {
        return [];
      }
      const levelList = derived.map(levelName).join(', ');
      return [
        i.aggregation === 'sum'
          ? $localize`:Download note on values of some levels (e.g. "County, Country") that are sums the app computed@@core.credits.computedSums:${i.name}:indicator:: ${levelList}:levels: values computed by ${appName}:app: as sums of smaller areas`
          : $localize`:Download note on values of some levels (e.g. "County, Country") the app computed from smaller areas@@core.credits.computedFromSmaller:${i.name}:indicator:: ${levelList}:levels: values computed by ${appName}:app: from smaller areas`,
      ];
    });
  const modelled = dataset.indicators
    .filter((i) => !indicatorIds || indicatorIds.includes(i.id))
    .flatMap((i) => modelledNote(i) ?? []);
  return {
    kind: 'dataset',
    id: dataset.id,
    title: dataset.title,
    ...(dataset.licence ? { licence: dataset.licence } : {}),
    sources,
    computed,
    ...(modelled.length > 0 ? { modelled } : {}),
  };
}

export function overlayCredit(overlay: OverlayInfo, sources: readonly SourceInfo[]): CreditPart {
  return {
    kind: 'overlay',
    id: overlay.id,
    title: overlay.title,
    ...(overlay.licence ? { licence: overlay.licence } : {}),
    sources,
    computed: [],
  };
}

/** The boundary polygons of a level; null when the catalog names no source for them. */
export function boundaryCredit(
  level: GeoLevel,
  levelName: string,
  source: SourceInfo | undefined,
): CreditPart | null {
  return source
    ? {
        kind: 'boundaries',
        id: level,
        title: $localize`:Title of a boundary layer in a download, e.g. "County boundaries"@@core.credits.boundariesTitle:${levelName}:level: boundaries`,
        sources: [source],
        computed: [],
      }
    : null;
}

/** The credits of a download: its parts (empty ones left out) and the disclaimer. */
export function credits(
  parts: readonly (CreditPart | null | undefined)[],
  appName: string,
): Credits {
  // The same artifact named twice (two indicators of one dataset) is listed once, with the notes of both.
  const byKey = new Map<string, CreditPart>();
  for (const p of parts) {
    if (!p) {
      continue;
    }
    const key = `${p.kind}/${p.id}`;
    const seen = byKey.get(key);
    const modelled = [...new Set([...(seen?.modelled ?? []), ...(p.modelled ?? [])])];
    byKey.set(
      key,
      seen
        ? {
            ...seen,
            computed: [...new Set([...seen.computed, ...p.computed])],
            ...(modelled.length > 0 ? { modelled } : {}),
          }
        : p,
    );
  }
  return { parts: [...byKey.values()], disclaimer: dataDisclaimer(appName) };
}

/** Each source once, in the order the parts name them. */
export function creditSources(c: Credits): SourceInfo[] {
  const byId = new Map<string, SourceInfo>();
  for (const s of c.parts.flatMap((p) => p.sources)) {
    if (!byId.has(s.id)) {
      byId.set(s.id, s);
    }
  }
  return [...byId.values()];
}

/** Every required attribution once, joined: "Source: Eurostat · © OpenStreetMap contributors". */
export function attributionText(c: Credits): string {
  return [...new Set(creditSources(c).map((s) => s.attribution))].join(' · ');
}

/** The note lines of a CSV download (`toCsv` writes each as a `#` row). */
export function creditLines(c: Credits): string[] {
  const parts = c.parts.map((p) => {
    const licence = p.licence
      ? $localize`:CSV note on the own licence of the data in the file@@core.credits.ownLicence:licence of this data: ${p.licence.name}:licence: (${p.licence.url}:url:); keep it and the attributions below with any copy`
      : $localize`:CSV note when the data has no licence of its own@@core.credits.sourcesLicence:licence: each source’s licence below applies`;
    const sources = p.sources.map((s) => s.name).join('; ');
    switch (p.kind) {
      case 'dataset':
        return $localize`:CSV note on a dataset in the file@@core.credits.datasetLine:Dataset “${p.title}:title:” (${p.id}:id:); ${licence}:licence:; sources: ${sources}:sources:.`;
      case 'overlay':
        return $localize`:CSV note on a map layer (overlay) in the file@@core.credits.overlayLine:Map layer “${p.title}:title:” (${p.id}:id:); ${licence}:licence:; sources: ${sources}:sources:.`;
      case 'geography':
        return $localize`:CSV note on the points distances between places are measured from@@findNear.credit.line:Points distances are measured from: “${p.title}:title:” (${p.id}:id:); ${licence}:licence:; sources: ${sources}:sources:.`;
      default:
        return $localize`:CSV note on boundary polygons in the file@@core.credits.boundariesLine:Boundaries “${p.title}:title:” (${p.id}:id:); ${licence}:licence:; sources: ${sources}:sources:.`;
    }
  });
  const sources = creditSources(c).map(
    (s) =>
      $localize`:CSV note on one source (name, publisher, address, required attribution, licence)@@core.credits.sourceLine:Source “${s.name}:name:” (${s.publisher}:publisher:, ${s.url}:url:); attribution: “${s.attribution}:attribution:”; licence: ${s.licence.name}:licence: (${s.licence.url}:licenceUrl:).`,
  );
  const computed = c.parts
    .flatMap((p) => p.computed)
    .map(
      (n) =>
        $localize`:CSV note on values the app computed; NOTE is one of the computed-value sentences@@core.credits.computedLine:Computed: ${n}:note:.`,
    );
  // One note row per modelled indicator (ADR-0041), in words.
  const modelled = c.parts.flatMap((p) => p.modelled ?? []).map((n) => `${n}.`);
  return [...parts, ...sources, ...computed, ...modelled, c.disclaimer];
}

export type JsonLicence = LicenceRef;

/**
 * Top-level members of a JSON or GeoJSON download: `attribution` (every required attribution, joined with " · "),
 * `licence` (the own licence of the data in the file, when its parts have one and only one), `sources`, `contents`
 * (what the file holds; `licence` absent = each source's applies) and `disclaimer`. Published observation files and
 * overlay GeoJSON carry the same members, in English (ADR-0025, 2026-12-04 amendment).
 */
export type JsonCredits = ArtifactCredits;

export function jsonCredits(c: Credits): JsonCredits {
  const own = [
    ...new Map(
      c.parts.flatMap((p) => (p.licence ? [[p.licence.id, p.licence] as const] : [])),
    ).values(),
  ];
  return {
    attribution: attributionText(c),
    ...(own.length === 1 ? { licence: licenceRef(own[0]) } : {}),
    sources: creditSources(c).map((s) => ({
      id: s.id,
      name: s.name,
      publisher: s.publisher,
      url: s.url,
      attribution: s.attribution,
      licence: { ...licenceRef(s.licence), commercialUse: s.licence.commercialUse },
    })),
    contents: c.parts.map((p) => ({
      type: p.kind,
      id: p.id,
      title: p.title,
      ...(p.licence ? { licence: licenceRef(p.licence) } : {}),
      sources: p.sources.map((s) => s.id),
      ...(p.computed.length > 0 ? { computed: p.computed } : {}),
    })),
    disclaimer: c.disclaimer,
  };
}

function licenceRef(l: Licence): JsonLicence {
  return { id: l.id, name: l.name, url: l.url };
}

/**
 * The language of the credits in published files (ADR-0025, 2026-12-04 amendment): English, the catalog's language
 * (ADR-0029), since one set of files serves every language build (ADR-0026).
 */
export const PUBLISHED_CREDITS_LANGUAGE = SOURCE_LANGUAGE;

/** The credit members a published file carries, or null when it has none (files published before 2026-12-04). */
export function fileCredits(file: Partial<ArtifactCredits>): ArtifactCredits | null {
  const { attribution, licence, sources, contents, disclaimer } = file;
  return typeof attribution === 'string' &&
    Array.isArray(sources) &&
    Array.isArray(contents) &&
    typeof disclaimer === 'string'
    ? { attribution, ...(licence ? { licence } : {}), sources, contents, disclaimer }
    : null;
}

/**
 * The credits of a JSON download of one published file. The file's own members are reused as published when it has
 * them, they credit the same artifacts as `own` and the page is in their language (English), so the download does not
 * build them a second time; otherwise (an older file, or the /ro/ build) the app's credits in the page's language.
 */
export function downloadCredits(file: Partial<ArtifactCredits>, own: Credits): JsonCredits {
  const published = fileCredits(file);
  const key = (type: string, id: string): string => `${type}/${id}`;
  const same =
    published !== null &&
    published.contents.map((c) => key(c.type, c.id)).join() ===
      own.parts.map((p) => key(p.kind, p.id)).join();
  return same && appLanguage() === PUBLISHED_CREDITS_LANGUAGE ? published : jsonCredits(own);
}
