/**
 * Published artifact contract, schema version 2 (ADR-0044: core catalog, details and texts files; ARCHITECTURE_AND_DESIGN.md §6): the app's view of
 * src/API/LocatrixApi/Locatrix.Domain/Catalog/*.cs. Checked at compile time against the types generated from the
 * artifact JSON Schemas (`contract.ts`, ADR-0033); the value lists come from there.
 */
import type { DatasetItems, IndicatorListing, SourceTable } from './items';
import type {
  Aggregation,
  BandRating,
  CatalogTextsPart,
  CommercialUse,
  DatasetStatus,
  IndicatorConcept,
  IndicatorCounts,
  IndicatorDirection,
  IndicatorKind,
  IndicatorMoneyBasis,
  IndicatorSensitivity,
  OverlayGeometry,
  OverlayHue,
  OverlayPropertyKind,
  OverlayTimeResolution,
  RankingMode,
  TemporalResolution,
} from './generated/artifacts';
import { GeoLevel, PlaceCentresFile } from './geography';
import type { OverlayTiles, OverlayTime } from './overlay-parts';
import type { PlaceFiles } from './place';
import type { UnitForms } from './catalog-texts';

export type {
  CatalogDescriptions,
  CatalogTexts,
  IndicatorDescriptions,
  UnitForms,
} from './catalog-texts';

export type {
  Aggregation,
  BandRating,
  CatalogTextsPart,
  CommercialUse,
  DatasetStatus,
  IndicatorConcept,
  IndicatorDirection,
  IndicatorKind,
  IndicatorMoneyBasis,
  IndicatorSensitivity,
  OverlayGeometry,
  OverlayHue,
  OverlayPropertyKind,
  OverlayTimeResolution,
  RankingMode,
  TemporalResolution,
};

export interface Catalog {
  readonly schemaVersion: number;
  readonly generatedAt: string;
  readonly countries: readonly CountryInfo[];
  readonly sources: readonly SourceInfo[];
  readonly datasets: readonly DatasetInfo[];
  /** Map overlays (ADR-0013); absent in catalogs built before they existed. */
  readonly overlays?: readonly OverlayInfo[];
  /** Display names of the dataset and overlay category ids (ADR-0029); absent in older catalogs. */
  readonly categories?: readonly CategoryInfo[];
  /** God's Eye scenes (ADR-0043): stored views with a question; absent when the build published none. */
  readonly scenes?: readonly SceneInfo[];
  /** Live layers (ADR-0050): feeds the browser fetches itself, never published values; absent when there are none. */
  readonly live?: readonly LiveLayerInfo[];
  /**
   * How a count is written with its unit (ADR-0029, ADR-0070): unit text → CLDR plural category → form (`{"units":
   * {"one": "unit"}}`). Published keyed by the English unit with English forms; `localiseCatalog` keys it by the unit
   * text the build shows, with that language's forms (`CatalogTexts.unitForms`). Absent when none (older data).
   */
  readonly unitForms?: UnitForms;
}

/**
 * A live layer (ADR-0050): the only URLs the app may fetch live; shown with "Live · not checked by Clar", never
 * ranked, coloured by rating or stored.
 */
export interface LiveLayerInfo {
  readonly id: string;
  readonly countryCode: string;
  readonly title: string;
  readonly sourceIds: readonly string[];
  /** The feed URL; `{window}` is replaced by one of `windows`. */
  readonly url: string;
  /** How it is drawn: `points` today. */
  readonly kind: string;
  /**
   * How its answer is read (ADR-0063): the key of its adapter in `shared/live/` (`usgs-geojson`). A feed kind this
   * build does not know is named in the panel, never fetched or drawn.
   */
  readonly feed: string;
  /** The source's cadence; never polled faster. */
  readonly refreshSeconds: number;
  readonly windows?: readonly string[];
  /** [west, south, east, north]; absent = the country's box. */
  readonly bbox?: readonly number[];
  /** Ids it had before (`usgs-earthquakes`, ADR-0063): a link's `live=` list naming one is rewritten (`former-ids.ts`). */
  readonly formerIds?: readonly string[];
}

/** A God's Eye scene (ADR-0043): a stored view of published layers with a question that asks, never a result. */
export interface SceneInfo {
  readonly id: string;
  readonly countryCode: string;
  readonly title: string;
  readonly question: string;
  readonly lookFor: string;
  /** What the reader should keep in mind (each layer's period, a source's scope). */
  readonly caveats: readonly string[];
  readonly view: SceneView;
  /** The same question in Analytics → Correlation; absent when it has none. */
  readonly scatter?: SceneScatter;
}

/** What a scene shows. `values` is a value-view URL word (`change`, `diff`, `capita`, `km2`); absent = as published. */
export interface SceneView {
  readonly level: string;
  readonly fill: SceneIndicator;
  readonly compare?: SceneIndicator;
  readonly overlays?: readonly string[];
  readonly values?: string;
  /** The earlier period of a change or difference view. */
  readonly from?: string;
  /** A place to select and frame; else `bbox`; else the country. */
  readonly place?: string;
  /** [west, south, east, north] in degrees. */
  readonly bbox?: readonly number[];
  /** How overlays of `overlays` are coloured: at most one measure per overlay; absent = their default colours. */
  readonly measures?: readonly SceneMeasure[];
}

/** An overlay of a scene coloured by one of its declared measures (`OverlayStyle.measures`). */
export interface SceneMeasure {
  readonly overlayId: string;
  readonly property: string;
}

/** An indicator of a scene; `period` absent = the indicator's default period. */
export interface SceneIndicator {
  readonly datasetId: string;
  readonly indicatorId: string;
  readonly period?: string;
}

export interface SceneScatter {
  readonly x: SceneIndicator;
  readonly y: SceneIndicator;
  readonly level: string;
}

export interface CategoryInfo {
  readonly id: string;
  readonly name: string;
  /** The category this one sits under (ADR-0047, one level); absent for a top-level category. */
  readonly parent?: string;
  /** Former category ids whose `?category=` links open this one (ADR-0047). */
  readonly aliases?: readonly string[];
}

export interface CountryInfo {
  readonly code: string;
  readonly name: string;
  readonly geographyEdition: string;
  readonly levels: readonly GeoLevelInfo[];
  readonly entitiesPath: string;
  readonly codesPath?: string; // Path of `geo/<CC>/codes.json` (the places' codes in other registers), from contract 5.
  /** Level id → relative path of the boundary GeoJSON. */
  readonly boundaries: Readonly<Partial<Record<GeoLevel, string>>>;
  /** Level id → id of the source the boundaries come from (absent in catalogs built before it existed). */
  readonly boundarySources?: Readonly<Partial<Record<GeoLevel, string>>>;
  readonly bbox: readonly [number, number, number, number] | null; // [minLon, minLat, maxLon, maxLat]
  readonly centres?: PlaceCentresFile; // Where people live in each lowest-level place (ADR-0105), if published.
  /** Level id → vector tiles of its boundaries (ADR-0016); a level without one is drawn from `boundaries`' GeoJSON. */
  readonly boundaryTiles?: Readonly<Partial<Record<GeoLevel, BoundaryTiles>>>;
  /** Headline indicators (ADR-0029) of a contract 3 catalog only (ADR-0065); read `CatalogStore.featured()`. */
  readonly featured?: FeaturedIndicators;
  /** Where the place files are (ADR-0037); absent in older catalogs, then a place's values come from the datasets. */
  readonly places?: PlaceFiles;
  /** Path of the country's `representation/<CC>.json` (ADR-0048); absent when none is published. */
  readonly representation?: string;
  readonly timetable?: string; // Path of `timetables/<CC>.json` (ADR-0051), if published.
  readonly timetableTracks?: string; // Path of `timetables/<CC>.tracks.json` (ADR-0110, the track of its trains), if published.
  /** Path of the country's `transit/<CC>/index.json` (ADR-0074, scheduled city transit); absent when none is published. */
  readonly transit?: string;
  readonly searchIndex?: string; // Path of `search/<CC>/features.json` (ADR-0075, overlay feature names), if published.
  /** Path of the country's `content/<CC>.json` (ADR-0063: dashboard, level words, examples); absent when none is published. */
  readonly content?: string;
  readonly knowledge?: string; // Path of `knowledge/<CC>.json` (ADR-0100: concepts, relations, themes), if published.
  readonly timetableStops?: string; // Path of `timetable-stops/<CC>.json` (places with a timetable stop), if published.
}

/**
 * Headline indicators chosen by the pipeline; each one's dataset and indicator are in the catalog. The shape of a
 * contract 3 catalog's `featured`, and what `CatalogStore.featured()` gives for either contract (ADR-0065).
 */
export interface FeaturedIndicators {
  readonly kpis: readonly FeaturedKpi[];
  readonly rankings: readonly FeaturedRanking[];
}

/** A national value with its change over `lag` periods. */
export interface FeaturedKpi extends IndicatorRef {
  readonly label: string;
  readonly lag: number;
}

/** Places of the coarsest level with boundaries ranked by value, or by change over `lag` periods. */
export interface FeaturedRanking extends IndicatorRef {
  readonly title: string;
  readonly mode: RankingMode;
  readonly lag?: number;
}

/**
 * A PMTiles archive of one boundary level: one MVT layer `layer` with a feature per place carrying `id` (the canonical
 * id) and `name`, plus a file with each place's bounding box (`BoundsArtifact`).
 */
export interface BoundaryTiles {
  readonly path: string;
  readonly layer: string;
  readonly minZoom: number;
  readonly maxZoom: number;
  readonly boundsPath: string;
}

export interface GeoLevelInfo {
  readonly id: GeoLevel;
  readonly name: string;
  readonly hasBoundaries: boolean;
  /** Plural display name ("Counties"); absent in older catalogs. */
  readonly plural?: string;
  /**
   * How to count places of the level, per language and plural category ("{n} county" / "{n} counties"; Romanian
   * one / few / other: "{n} județ", "{n} județe", "{n} de județe"). `{n}` is the formatted number.
   */
  readonly counts?: Readonly<
    Record<string, Readonly<Partial<Record<Intl.LDMLPluralRule, string>>>>
  >;
}

export interface Licence {
  readonly id: string;
  readonly name: string;
  readonly url: string;
  readonly commercialUse: CommercialUse;
}

/** A licence named in credits: id, name and the address of its text. */
export interface LicenceRef {
  readonly id: string;
  readonly name: string;
  readonly url: string;
}

/**
 * Credits as top-level members of a JSON or GeoJSON file (ADR-0025): what the app's JSON downloads write and, since its
 * 2026-12-04 amendment, what every published observations file (single file, manifest, yearly part) and overlay GeoJSON
 * carries, in English (mirrors `Locatrix.Domain/Catalog/ArtifactCredits.cs`). Optional in published files: older files
 * have none.
 */
export interface ArtifactCredits {
  /** Every required attribution, each once, joined with " · ". */
  readonly attribution: string;
  /** The own licence of the data in the file, when its parts have one (and only one); else each source's applies. */
  readonly licence?: LicenceRef;
  readonly sources: readonly CreditSource[];
  /** What the file holds; `licence` absent = each source's licence applies. */
  readonly contents: readonly CreditContent[];
  readonly disclaimer: string;
}

export interface CreditSource {
  readonly id: string;
  readonly name: string;
  readonly publisher: string;
  readonly url: string;
  readonly attribution: string;
  readonly licence: LicenceRef & { readonly commercialUse: CommercialUse };
}

export interface CreditContent {
  /** `boundaries`: the id is the level; `geography` (`entities.json`): the id is the country code. */
  readonly type: 'dataset' | 'overlay' | 'boundaries' | 'geography';
  readonly id: string;
  readonly title: string;
  readonly licence?: LicenceRef;
  /** Ids of its sources (details in `ArtifactCredits.sources`). */
  readonly sources: readonly string[];
  /** Plain-words notes on the values the app or pipeline computed; absent when none. */
  readonly computed?: readonly string[];
}

export interface SourceInfo {
  readonly id: string;
  readonly name: string;
  readonly publisher: string;
  readonly url: string;
  readonly licence: Licence;
  readonly attribution: string;
  /** The publisher's small square icon, a path under the data folder (ADR-0085); absent when none was found. */
  readonly icon?: string;
  /** The publisher's logo, a path under the data folder (ADR-0085); absent when none was found. */
  readonly logo?: string;
  /** True when much of the logo is light on transparency: drawn on a dark plate on light pages (ADR-0085). */
  readonly logoLight?: boolean;
}

/**
 * An indicator as the core catalog lists it. Its description is in the details (`IndicatorDetails`, ADR-0044
 * 2026-12-04 amendment): read it with `CatalogStore.indicatorDescription` or show it with `lx-indicator-description`.
 */
export interface IndicatorDefinition {
  readonly id: string;
  readonly name: string;
  readonly unit: string;
  readonly aggregation: Aggregation;
  readonly decimals: number;
  /** Levels whose values were computed by Clar rather than published by the source. */
  readonly derivedLevels: readonly GeoLevel[];
  /** Set when Clar computes the indicator from other datasets: the formula in plain words. */
  readonly formula?: string;
  /** Which side of the national value is better; absent when neither is (ADR-0015). Rates and shares only. */
  readonly direction?: IndicatorDirection;
  /** Observed (absent, the default) or modelled: a projection, never ranked against observations (ADR-0041). */
  readonly kind?: IndicatorKind;
  /** The scenario of a modelled indicator ("RCP4.5"); absent for observed ones. */
  readonly scenario?: string;
  /**
   * Identity, civic or justice data (ADR-0048): neutral colours, no direction, never ranked, no movers, KPIs or
   * stand-outs, a fixed note. Read through `shared/indicators/indicator-traits.ts`.
   */
  readonly sensitivity?: IndicatorSensitivity;
  /** Makes the indicator categorical (ADR-0048): values are the codes, shown by their labels in a qualitative palette. */
  readonly categories?: readonly ValueCategory[];
  /** The total indicator of the same dataset this one is a part of (ADR-0048): drawn in one full bar. */
  readonly partOf?: string;
  /** Two indicators of the same dataset bounding this one, e.g. a model ensemble's spread (ADR-0041 amendment). */
  readonly band?: IndicatorBand;
  /** What a money indicator's lei are (ADR-0046): allocated, contracted, paid or executed; shown with every value. */
  readonly moneyBasis?: IndicatorMoneyBasis;
  /** What the indicator is (ADR-0057): a population or an area, so value views find their denominators in the catalog. */
  readonly concept?: IndicatorConcept;
  /** A cited target or limit the indicator is measured against (ADR-0057); only with a direction. */
  readonly reference?: CitedReference;
  /** The source's own table the values come from, with a link to open it (ADR-0084). */
  readonly table?: SourceTable;
  /** A count whose source gives only totals; `related` names another source's list of the same things (ADR-0084). */
  readonly listing?: IndicatorListing;
  /** The published counts a share is made of (ADR-0103): "3 of 11 candidates". */
  readonly counts?: IndicatorCounts;
}

/** A cited target or limit (ADR-0057), in the indicator's unit. Before `inForceFrom` the worse side is never red. */
export interface CitedReference {
  readonly value: number;
  readonly label: string;
  readonly citation: string;
  readonly url: string;
  readonly inForceFrom?: number;
}

/** One value of a categorical indicator (ADR-0048): the integer code its observations hold and its label. */
export interface ValueCategory {
  readonly code: number;
  readonly label: string;
  /** The value's own colour, light theme (ADR-0048 amendment: the main parties); absent: a neutral slot. */
  readonly color?: string;
}

/** The indicators bounding another (ADR-0041 amendment): ids of the same dataset and what the band is. */
export interface IndicatorBand {
  readonly low: string;
  readonly high: string;
  readonly label: string;
}

/** When and from what the values came. The source URLs and notes are in the details (`CatalogEntryDetails`, ADR-0044). */
export interface Provenance {
  readonly retrievedAt: string;
  readonly sourceUpdatedAt: string | null;
  readonly geographyEdition: string;
}

/**
 * `catalog-details.json` (ADR-0044): what only the dataset page, About and the overlay card read, and the indicators'
 * descriptions (2026-12-04 amendment; Explore reads them from `catalog-descriptions/` since wave 15), loaded on first need
 * (`LocatrixDataSource.catalogDetails()`, `CatalogStore.details`). Same `generatedAt` as the catalog of its build.
 */
export interface CatalogDetails {
  readonly schemaVersion: number;
  readonly generatedAt: string;
  readonly datasets: readonly CatalogEntryDetails[];
  readonly overlays: readonly CatalogEntryDetails[];
}

/**
 * A dataset's or overlay's details: its provenance's source URLs and notes, a dataset's indicator descriptions (texts in
 * the build's language once loaded).
 */
export interface CatalogEntryDetails {
  readonly id: string;
  readonly sourceUrls: readonly string[];
  readonly notes: readonly string[];
  /** A dataset's indicators with their descriptions, in the catalog's order; absent for an overlay. */
  readonly indicators?: readonly IndicatorDetails[];
}

/** An indicator's description, kept out of the core catalog (ADR-0044, 2026-12-04 amendment). */
export interface IndicatorDetails {
  readonly id: string;
  readonly description: string;
}

export interface DatasetInfo {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly category: string;
  readonly tags: readonly string[];
  readonly sourceIds: readonly string[];
  readonly countryCode: string;
  readonly geoLevels: readonly GeoLevel[];
  readonly temporalResolution: TemporalResolution;
  readonly updateFrequency: string;
  readonly periods: readonly string[];
  readonly indicators: readonly IndicatorDefinition[];
  readonly entityCount: number;
  readonly observationCount: number;
  readonly status: DatasetStatus;
  readonly version: string;
  readonly observationsPath: string;
  readonly provenance: Provenance;
  /** Status flags the source attaches to some values, in the source's words (ADR-0009 amendment); absent when none. */
  readonly flags?: readonly ObservationFlag[];
  /**
   * The dataset's own licence when a share-alike source requires one (ODbL for OpenStreetMap data, ADR-0018);
   * absent when each source's licence applies.
   */
  readonly licence?: Licence;
  /** The ids it was published under before (ADR-0063); links naming one are rewritten to `id`. Absent when none. */
  readonly formerIds?: readonly string[];
  /**
   * The records the dataset's counts are made of (ADR-0083: which museums, which schools), in `datasets/<id>/items.json`;
   * absent when the source publishes only the numbers.
   */
  readonly items?: DatasetItems;
}

/** A source status flag ("p" = "provisional"), listed once per code used by the dataset's observations. */
export interface ObservationFlag {
  readonly code: string;
  /** The source's label; absent when the source did not describe the code (reported in the build report). */
  readonly label?: string;
  /** How many published observations carry the code. */
  readonly count: number;
  /**
   * True when the source's code list says the code marks a break in the time series (Eurostat "b"); trend charts
   * draw the break (ADR-0009, 2026-12-03 amendment). Absent otherwise.
   */
  readonly seriesBreak?: boolean;
  /** True for "none recorded" where coverage is incomplete: kept, but no colour class or rank, hatched (ADR-0027). */
  readonly coverageGap?: boolean;
  /** True when the code marks a share of too few people or firms to rank or judge (ADR-0103); shown and coloured. */
  readonly smallGroup?: boolean;
}

/** A map layer of points, lines or polygons that are not values of a place (stations, rivers, protected areas). */
export interface OverlayInfo {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly category: string;
  readonly countryCode: string;
  readonly geometry: OverlayGeometry;
  readonly sourceIds: readonly string[];
  /** What the features describe in time, in words ("2025", "1973–2026", "as of 2025-02-06"). */
  readonly period: string;
  readonly featureCount: number;
  readonly status: DatasetStatus;
  readonly version: string;
  readonly path: string;
  /** Properties shown to users, in display order. Every feature also has `id` and `name`. */
  readonly properties: readonly OverlayProperty[];
  readonly style: OverlayStyle;
  readonly provenance: Provenance;
  /**
   * Vector tiles of the features (ADR-0016): when present the map draws them instead of the GeoJSON file, except while
   * it shows the file's own period ({@link OverlayInfo.filePeriod}).
   */
  readonly tiles?: OverlayTiles;
  /** The layer's own licence when a share-alike source requires one (ADR-0018). */
  readonly licence?: Licence;
  /** Shown one period at a time by this date property (ADR-0045); absent: every feature at once. */
  readonly time?: OverlayTime;
  /** The ids it was published under before (ADR-0063: `earthquakes`); links naming one are rewritten to `id`. */
  readonly formerIds?: readonly string[];
  readonly byteSize?: number; // Bytes of `path` as published: what an untiled layer loads when on, nearby or downloaded.
  /** The one period ("2025") the file at `path` holds, whole, of a layer by period; absent when it is not known to. */
  readonly filePeriod?: string;
  /** With tiles: how many features the file at `path` holds, which can be fewer than `featureCount`. */
  readonly fileFeatureCount?: number;
}

export interface OverlayProperty {
  readonly id: string;
  readonly name: string;
  readonly kind: OverlayPropertyKind;
  readonly unit?: string;
  readonly decimals?: number;
  /** How good or bad a number is against a cited reference (named in the overlay notes), in ascending order. */
  readonly bands?: readonly ValueBand[];
  /** Properties about one thing (one pollutant); a card leaves a group out when none of them has a value. */
  readonly group?: string;
}

/** Values up to and including `upTo` (above the previous band's bound); the last band has no `upTo`. */
export interface ValueBand {
  readonly upTo?: number;
  readonly rating: BandRating;
  readonly label: string;
}

export interface OverlayStyle {
  /** Category property that sets the colour, with its categories in legend order. */
  readonly colorBy?: string;
  readonly categories?: readonly {
    readonly value: string;
    readonly label: string;
    /**
     * 1 (least) to 3 (most severe), when a cited source ranks the categories (IGSU's flood depths): drawn on the
     * "worse" ramp with a warning icon instead of categorical colours (ADR-0015, ADR-0017).
     */
    readonly severity?: number;
    readonly icon?: string; // Its features' icon; none: the layer's.
  }[];
  /** What the features are pictures of: a Material Symbols name (ADR-0109); one the app lacks is ignored. */
  readonly icon?: string;
  /** Numeric property that sets the point size, over `sizeDomain` [min, max]. */
  readonly sizeBy?: string;
  readonly sizeDomain?: readonly [number, number];
  /** Numeric properties the reader may colour the features by instead of the categories. */
  readonly measures?: readonly string[];
  /**
   * The categories are classes from least to most (population density), neither better nor worse: drawn light → dark
   * on one neutral hue, as a solid layer without outlines (ADR-0022).
   */
  readonly ordered?: boolean;
  /** The subject's own hue: "green" (nature) is drawn in greens, not the categorical slots; absent: those. */
  readonly hue?: OverlayHue;
}

export type OverlayValue = string | number | null;

export interface OverlayFeature {
  readonly type: 'Feature';
  readonly id: string;
  readonly properties: { readonly id: string; readonly name: string } & Readonly<
    Record<string, OverlayValue>
  >;
  readonly geometry: {
    readonly type: 'Point' | 'LineString' | 'MultiLineString' | 'Polygon' | 'MultiPolygon';
    readonly coordinates: unknown;
  };
}

/** An overlay's GeoJSON; published files carry their credits as RFC 7946 foreign members (ADR-0025 amendment). */
export interface OverlayCollection extends Partial<ArtifactCredits> {
  readonly type: 'FeatureCollection';
  /** The contract's version (ADR-0063): 5, or 4 in files the data source still reads. */
  readonly schemaVersion?: number;
  readonly features: readonly OverlayFeature[];
}

/** Identifies one indicator of one dataset across the UI. */
export interface IndicatorRef {
  readonly datasetId: string;
  readonly indicatorId: string;
}

/** An indicator together with its dataset, for pickers and labels. */
export interface IndicatorOption {
  readonly key: string;
  readonly ref: IndicatorRef;
  readonly dataset: DatasetInfo;
  readonly indicator: IndicatorDefinition;
}

export function indicatorKey(ref: IndicatorRef): string {
  return `${ref.datasetId}/${ref.indicatorId}`;
}

export function parseIndicatorKey(key: string): IndicatorRef | null {
  const [datasetId, indicatorId] = key.split('/');
  return datasetId && indicatorId ? { datasetId, indicatorId } : null;
}
