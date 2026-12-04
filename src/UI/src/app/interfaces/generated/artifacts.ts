/**
 * The published artifacts' types, generated from the JSON Schemas in schema/ (ADR-0033) by scripts/generate-interfaces.mjs.
 * Do not edit: change Locatrix.Domain, run `dotnet run --project src/API/LocatrixApi/Locatrix.Cli -- schema` from
 * the repository root, then `npm run schema:types`. interfaces/contract.ts checks the hand-written interfaces against
 * these types.
 *
 * Roots: BoundaryFeatureCollection (boundaries.schema.json), BoundsFile (bounds.schema.json), BuildReport (build-report.schema.json), PublishedCatalog (catalog.schema.json), GeographyArtifact (entities.schema.json), ObservationsManifest (observations-manifest.schema.json), ObservationsYearPart (observations-year.schema.json), ObservationsFile (observations.schema.json), OverlayFeatureCollection (overlay-features.schema.json).
 */

/**
 * `sum`: Additive measure: values may be summed up the hierarchy. `none`: Non-additive (rates, ratios, per-capita):
 * never summed.
 */
export type Aggregation = 'sum' | 'none';

/**
 * The credits a published observations file (single file, manifest and every yearly part) and an overlay GeoJSON
 * carry as top-level members, before the data (ADR-0025, 2026-12-04 amendment; ADR-0009 note): the same members,
 * shape and English wording as the web app's JSON downloads (`jsonCredits` in `utils/download-credits.ts`). Optional
 * for readers: files published before them have none, and readers ignore members they do not know (RFC 7946 §6.1
 * foreign members in GeoJSON). Written in English, the catalog's language; the web app localises a download
 * (ADR-0029).
 */
export interface ArtifactCredits {
  /** Every required attribution of the sources, each once, joined with " · ". */
  readonly attribution: string;
  /** The artifact's own licence (ODbL for OpenStreetMap data, ADR-0018); null when each source's applies. */
  readonly licence?: LicenceRef;
  /** Each source once, in the order the artifact names them. */
  readonly sources: readonly CreditSource[];
  /** What the file holds (one entry: the dataset or the layer), with the values the pipeline computed. */
  readonly contents: readonly CreditContent[];
  /** The data disclaimer the web app shows under the sources and writes into every download. */
  readonly disclaimer: string;
}

/** `fair`: Acceptable today, but short of a stricter or later reference. */
export type BandRating = 'good' | 'fair' | 'poor';

/** A bounding box: [west, south, east, north] in degrees (EPSG:4326). */
export type Bbox = readonly [number, number, number, number];

/** One place: its canonical id (feature and properties), its name and its polygon. */
export interface BoundaryFeature {
  readonly type: 'Feature';
  readonly id: string;
  /** The place's canonical id and name. */
  readonly properties: {
    readonly id: string;
    readonly name: string;
  };
  readonly geometry: PolygonGeometry | MultiPolygonGeometry;
}

/** The places of one level as polygons. */
export interface BoundaryFeatureCollection {
  readonly type: 'FeatureCollection';
  readonly features: readonly BoundaryFeature[];
}

/**
 * A PMTiles archive of one boundary level (ADR-0016, 2026-12-02 amendment), drawn instead of the level's GeoJSON. Its
 * one MVT layer Layer holds a feature per place with the properties `id` (the canonical id, for feature-state) and
 * `name`. The GeoJSON stays published for downloads.
 */
export interface BoundaryTiles {
  readonly path: string;
  readonly layer: string;
  readonly minZoom: number;
  readonly maxZoom: number;
  /**
   * A JSON file with each place's bounding box (`{"level":…,"bounds":{"<id>":[west, south, east, north]}}`), so the
   * map can move to a place without downloading its polygon.
   */
  readonly boundsPath: string;
}

/** Each place's bounding box at one level, so the map can move to a place without downloading its polygon. */
export interface BoundsFile {
  readonly level: GeoLevel;
  /** Place id → its bounding box, rounded outwards. */
  readonly bounds: Readonly<Record<string, Bbox>>;
}

export interface BuildIssue {
  readonly severity: IssueSeverity;
  readonly code: string;
  readonly message: string;
  readonly context: string | null;
}

export interface BuildReport {
  readonly generatedAt: string;
  readonly steps: readonly BuildStepResult[];
  /** What this run was asked to build and what it added (ADR-0034); absent in reports written before it. */
  readonly run?: BuildRun;
}

export interface BuildRun {
  /** BuildModes: everything, `--only`, or `--changed` (with its rule for unknown sources). */
  readonly mode: string;
  /** The ids asked for (`--only`) or found changed (`--changed`); null when everything was built. */
  readonly requested: readonly string[] | null;
  /** Derived datasets rebuilt because they read a rebuilt dataset (directly or through another one). */
  readonly dependents: readonly string[];
  /** Derived datasets that read a rebuilt dataset but were left as they were (`--no-dependents`). */
  readonly notRebuilt?: readonly string[];
}

/** Outcome of one pipeline step (a dataset build, geography, or boundaries). */
export interface BuildStepResult {
  readonly id: string;
  readonly kind: string;
  readonly status: DatasetStatus;
  readonly startedAt: string;
  readonly durationMs: number;
  readonly rowsRead: number;
  readonly rowsPublished: number;
  readonly issues: readonly BuildIssue[];
  /**
   * The "last modified" of each source this step read, as the files it used say (ADR-0034); what `build --changed`
   * compares with the live sources. Absent for steps that read no source and in reports written before it.
   */
  readonly sources?: StepSources;
  /** Boundary steps: the hash of everything their files are made from, to skip an unchanged rebuild (ADR-0034). */
  readonly inputs?: StepInputs;
  /** The last `build --changed` check of this step: when, what each source said, and whether it ran. */
  readonly freshness?: StepFreshness;
}

/** A dataset or overlay category (the `category` of a dataset or overlay) with its display name ("Demographics"). */
export interface CategoryInfo {
  readonly id: string;
  readonly name: string;
}

export type CommercialUse = 'allowed' | 'not-allowed' | 'unconfirmed';

/** A country of the catalog: its geography edition, levels and the files of its geography. */
export interface CountryInfo {
  readonly code: string;
  readonly name: string;
  readonly geographyEdition: string;
  readonly levels: readonly GeoLevelInfo[];
  readonly entitiesPath: string;
  /** Level id → path of the level's boundary GeoJSON. */
  readonly boundaries: Readonly<Partial<Record<GeoLevel, string>>>;
  /** Level id → id of the source (in PublishedCatalog.Sources) the boundaries come from. */
  readonly boundarySources: Readonly<Partial<Record<GeoLevel, string>>>;
  /** The country's bounding box, [west, south, east, north] in degrees; null when unknown. */
  readonly bbox: Bbox | null;
  /**
   * Level id → vector tiles of that level's boundaries (ADR-0016, 2026-12-02 amendment). Optional: a level without an
   * entry, and catalogs written before the field existed, are drawn from the GeoJSON in CountryInfo.Boundaries.
   */
  readonly boundaryTiles?: Readonly<Partial<Record<GeoLevel, BoundaryTiles>>>;
  /** The country's headline indicators for a dashboard (ADR-0029); absent in older catalogs. */
  readonly featured?: FeaturedIndicators;
}

export interface CreditContent {
  /** What the entry is: `dataset`, `overlay` or `boundaries` (the download's `CreditPart.kind`). */
  readonly type: CreditContentType;
  readonly id: string;
  readonly title: string;
  /** Its own licence; null when each source's licence applies. */
  readonly licence?: LicenceRef;
  /** The ids of its sources (details in ArtifactCredits.Sources). */
  readonly sources: readonly string[];
  /** Plain-words notes on the values the pipeline computed (formulas, sums of smaller areas); null when none. */
  readonly computed?: readonly string[];
}

/** What a credits entry is (the web app's `CreditPart.kind`); published files hold `dataset` or `overlay`. */
export type CreditContentType = 'dataset' | 'overlay' | 'boundaries';

/** One source of the data, with the attribution its licence requires and the licence itself. */
export interface CreditSource {
  readonly id: string;
  readonly name: string;
  readonly publisher: string;
  readonly url: string;
  readonly attribution: string;
  readonly licence: Licence;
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
  readonly periods: readonly Period[];
  readonly indicators: readonly IndicatorDefinition[];
  readonly entityCount: number;
  readonly observationCount: number;
  readonly status: DatasetStatus;
  readonly version: Version;
  readonly observationsPath: string;
  readonly provenance: Provenance;
  readonly flags?: readonly ObservationFlag[];
  /**
   * The licence of the published artifact itself, when it is not simply each source's own: a derived database that
   * must be shared under its input's share-alike licence (ODbL for OpenStreetMap data, ADR-0018). Null otherwise.
   */
  readonly licence?: Licence;
}

/**
 * `partial`: Published, but some source rows could not be used (see build report). `stale`: The latest build failed;
 * the previously published version is still served.
 */
export type DatasetStatus = 'published' | 'partial' | 'stale' | 'failed';

/**
 * A country's headline indicators (ADR-0029, status task 4): what a dashboard features, chosen with the country's
 * pipeline configuration rather than in the web app. Labels and titles are catalog texts (translated through
 * PublishedCatalog.Texts); every value shown is still computed from the published observations.
 */
export interface FeaturedIndicators {
  readonly kpis: readonly FeaturedKpi[];
  readonly rankings: readonly FeaturedRanking[];
}

export interface FeaturedKpi {
  readonly datasetId: string;
  readonly indicatorId: string;
  readonly label: string;
  /** Compare with the value this many periods earlier (10 years, 12 months…). */
  readonly lag: number;
}

export interface FeaturedRanking {
  readonly datasetId: string;
  readonly indicatorId: string;
  readonly title: string;
  /** One of RankingMode values. */
  readonly mode: RankingMode;
  /** For growth and decline: the number of periods between the compared values. */
  readonly lag?: number;
}

export interface GeoCodes {
  readonly siruta?: string;
  readonly nuts?: string;
  readonly lau?: string;
  readonly countyCode?: string;
  readonly ochaPcode?: string;
}

/**
 * A geographic entity with a canonical id (see ADR-0003): ISO code for countries, NUTS code for NUTS levels,
 * "<CC>_<national code>" for LAU.
 */
export interface GeoEntity {
  readonly id: string;
  readonly countryCode: string;
  readonly level: GeoLevel;
  readonly name: string;
  readonly parentId?: string;
  readonly codes: GeoCodes;
  readonly kind?: string;
  readonly urban?: boolean;
  /**
   * Ids this place was published under before (ADR-0023), so links that name them still open it; null when none. A
   * former id is never the id of another entity.
   */
  readonly formerIds?: readonly string[];
}

/** Published geography reference artifact (geo/<CC>/entities.json). */
export interface GeographyArtifact {
  readonly countryCode: string;
  readonly edition: string;
  readonly source: string;
  readonly entities: readonly GeoEntity[];
}

export type GeoLevel = 'country' | 'nuts1' | 'nuts2' | 'nuts3' | 'lau' | 'locality';

export interface GeoLevelInfo {
  readonly id: GeoLevel;
  /** The level's name in the singular ("County"). */
  readonly name: string;
  readonly hasBoundaries: boolean;
  /** Its plural for headings and lists ("Counties"); absent in older catalogs (ADR-0029). */
  readonly plural?: string;
  /**
   * How a number of places of the level is written, per language code, by plural category of that language (CLDR:
   * `one`, `few`, `other`…), with `{n}` for the formatted number: English `{"one":"{n} county","other":"{n}
   * counties"}`, Romanian `{"one":"{n} județ","few":"{n} județe","other":"{n} de județe"}`. Per language rather than
   * through PublishedCatalog.Texts because languages have different categories.
   */
  readonly counts?: Readonly<Record<string, Readonly<Partial<Record<PluralCategory, string>>>>>;
}

/** The first 8 hex digits of the SHA-256 of the file's bytes. */
export type Hash = string;

export interface IndicatorDefinition {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly unit: string;
  readonly aggregation: Aggregation;
  readonly decimals: number;
  /** Levels whose values Locatrix computes as sums of smaller areas. */
  readonly derivedLevels: readonly GeoLevel[];
  /** For indicators Locatrix computes from other datasets: how, in plain words. Null otherwise. */
  readonly formula?: string;
  /**
   * Which side of the national value is better (IndicatorDirection), for rates, per-person values and shares only.
   * Null when no side is defensibly better; the web app then colours magnitude only (ADR-0015).
   */
  readonly direction?: IndicatorDirection;
}

export type IndicatorDirection = 'higher-is-better' | 'lower-is-better';

export interface InputFile {
  readonly source: string;
  readonly url: string;
  readonly sha256: string;
  readonly body?: string;
}

export type IssueSeverity = 'info' | 'warning' | 'error';

export interface Licence {
  readonly id: string;
  readonly name: string;
  readonly url: string;
  /** One of Licence.CommercialUse values. */
  readonly commercialUse: CommercialUse;
}

/** A licence named in credits: id, name and the address of its text (commercial use only on a source's). */
export interface LicenceRef {
  readonly id: string;
  readonly name: string;
  readonly url: string;
}

/** A GeoJSON MultiPolygon. */
export interface MultiPolygonGeometry {
  readonly type: 'MultiPolygon';
  readonly coordinates: readonly (readonly (readonly Position[])[])[];
}

/**
 * The row layout. The fifth column, `flag`, is written only when some value carries a source status flag (ADR-0009,
 * 2026-12-02 amendment).
 */
export type ObservationColumns =
  | readonly ['indicator', 'geo', 'period', 'value']
  | readonly ['indicator', 'geo', 'period', 'value', 'flag'];

/**
 * A status flag the source attaches to some of a dataset's values (ADR-0009, 2026-12-02 amendment). Listed once per
 * code used by the published observations, with the source's own words for it, so the web app never hard-codes them.
 */
export interface ObservationFlag {
  /** The code as published by the source (on observation rows in the `flag` column). */
  readonly code: string;
  /** The source's label ("provisional"); null when the source did not describe the code (reported). */
  readonly label?: string;
  /** How many published observations carry the code. */
  readonly count: number;
  /**
   * True when the source's code list says the code marks a break in the time series (Eurostat "b"), so the web app
   * can draw the break without knowing any source's codes; null otherwise (ADR-0009, 2026-12-03 amendment).
   */
  readonly seriesBreak?: boolean;
  /**
   * True when the code marks a value that records only that the source has nothing for the place, where its coverage
   * is known to be incomplete: a 0 that means "none recorded" (no pharmacy mapped in OpenStreetMap), not a measured
   * zero. The web app keeps the value but leaves it out of colour classes and ranks (ADR-0027); null otherwise.
   */
  readonly coverageGap?: boolean;
}

/**
 * One year of a dataset whose observations are published in parts (ADR-0009, 2026-12-03 amendment). The dataset's
 * observations file is then a manifest listing its parts; each part is an observations file of one year's rows.
 */
export interface ObservationPart {
  /** The four-digit year every period in the part starts with ("2024" holds "2024", "2024-Q1", "2024-06"). */
  readonly year: Year;
  /** The part's path, relative to the publish root. */
  readonly path: string;
  /** How many rows the part holds. */
  readonly observationCount: number;
  /** The first 8 hex digits of the SHA-256 of the part's bytes; readers may use it to bust caches. */
  readonly hash: Hash;
}

/**
 * One value, in the order of `columns`: indicator id, place id, period, value and, with a `flag` column, the source's
 * status code or null.
 */
export type ObservationRow = readonly [string, string, Period, number, (string | null)?];

/** A dataset's observations in one file. */
export interface ObservationsFile {
  /** The dataset's id in the catalog. */
  readonly datasetId: string;
  readonly version: Version;
  /** Every required attribution of the sources, each once, joined with " · ". */
  readonly attribution: string;
  /** The artifact's own licence (ODbL for OpenStreetMap data, ADR-0018); null when each source's applies. */
  readonly licence?: LicenceRef;
  /** Each source once, in the order the artifact names them. */
  readonly sources: readonly CreditSource[];
  /** What the file holds (one entry: the dataset or the layer), with the values the pipeline computed. */
  readonly contents: readonly CreditContent[];
  /** The data disclaimer the web app shows under the sources and writes into every download. */
  readonly disclaimer: string;
  readonly columns: ObservationColumns;
  readonly rows: readonly ObservationRow[];
}

/** The observations file of a dataset published per year: no rows, the list of its yearly files instead. */
export interface ObservationsManifest {
  /** The dataset's id in the catalog. */
  readonly datasetId: string;
  readonly version: Version;
  /** Every required attribution of the sources, each once, joined with " · ". */
  readonly attribution: string;
  /** The artifact's own licence (ODbL for OpenStreetMap data, ADR-0018); null when each source's applies. */
  readonly licence?: LicenceRef;
  /** Each source once, in the order the artifact names them. */
  readonly sources: readonly CreditSource[];
  /** What the file holds (one entry: the dataset or the layer), with the values the pipeline computed. */
  readonly contents: readonly CreditContent[];
  /** The data disclaimer the web app shows under the sources and writes into every download. */
  readonly disclaimer: string;
  readonly columns: ObservationColumns;
  readonly parts: readonly ObservationPart[];
  /** Indicator id → level → the sorted periods with at least one value, so a view loads only the years it shows. */
  readonly coverage: Readonly<
    Record<string, Readonly<Partial<Record<GeoLevel, readonly Period[]>>>>
  >;
  /**
   * Indicator id → year → the sorted ids of the places whose last row is in that year, before the indicator's last
   * year. Indicators with none are left out.
   */
  readonly earlier: Readonly<Record<string, Readonly<Record<string, readonly string[]>>>>;
}

/** One year's rows of a dataset published per year; every period starts with `year`. */
export interface ObservationsYearPart {
  /** The dataset's id in the catalog. */
  readonly datasetId: string;
  readonly year: Year;
  /** Every required attribution of the sources, each once, joined with " · ". */
  readonly attribution: string;
  /** The artifact's own licence (ODbL for OpenStreetMap data, ADR-0018); null when each source's applies. */
  readonly licence?: LicenceRef;
  /** Each source once, in the order the artifact names them. */
  readonly sources: readonly CreditSource[];
  /** What the file holds (one entry: the dataset or the layer), with the values the pipeline computed. */
  readonly contents: readonly CreditContent[];
  /** The data disclaimer the web app shows under the sources and writes into every download. */
  readonly disclaimer: string;
  readonly columns: ObservationColumns;
  readonly rows: readonly ObservationRow[];
}

export interface OverlayCategory {
  readonly value: string;
  readonly label: string;
  /**
   * For categories a cited source ranks from less to more severe (IGSU's flood depth classes): 1 (least) to 3 (most).
   * The web app then draws them on the "worse" ramp with a warning icon instead of neutral colours (ADR-0015). All or
   * none.
   */
  readonly severity?: number;
}

/**
 * A feature of an overlay: its id twice (feature and properties), its name, its declared properties and a point or
 * polygon.
 */
export interface OverlayFeature {
  readonly type: 'Feature';
  readonly id: string;
  /** `id`, `name` and the overlay's declared properties (the catalog's `properties`), a string, a number or null. */
  readonly properties: {
    readonly id: string;
    readonly name: string;
    readonly [key: string]: string | number | null;
  };
  readonly geometry: PointGeometry | PolygonGeometry | MultiPolygonGeometry;
}

/** An overlay's features, with its credits as foreign members before them. */
export interface OverlayFeatureCollection {
  readonly type: 'FeatureCollection';
  /** Every required attribution of the sources, each once, joined with " · ". */
  readonly attribution: string;
  /** The artifact's own licence (ODbL for OpenStreetMap data, ADR-0018); null when each source's applies. */
  readonly licence?: LicenceRef;
  /** Each source once, in the order the artifact names them. */
  readonly sources: readonly CreditSource[];
  /** What the file holds (one entry: the dataset or the layer), with the values the pipeline computed. */
  readonly contents: readonly CreditContent[];
  /** The data disclaimer the web app shows under the sources and writes into every download. */
  readonly disclaimer: string;
  readonly features: readonly OverlayFeature[];
}

export type OverlayGeometry = 'point' | 'polygon';

/** Hues an overlay may ask for (OverlayStyle.Hue). `green`: Nature: protected areas, forests. */
export type OverlayHue = 'green';

/**
 * A map layer of points or polygons that are not observations of a geographic entity (stations, earthquakes,
 * protected areas). Published as one GeoJSON file per overlay (ADR-0013), and optionally as vector tiles (ADR-0016).
 */
export interface OverlayInfo {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly category: string;
  readonly countryCode: string;
  /** One of OverlayGeometry values. */
  readonly geometry: OverlayGeometry;
  readonly sourceIds: readonly string[];
  /** What the features describe in time, in words (e.g. "2025", "1900–2026"). */
  readonly period: string;
  readonly featureCount: number;
  readonly status: DatasetStatus;
  readonly version: Version;
  readonly path: string;
  /** The feature properties shown to users, in display order. Every feature also has `name`. */
  readonly properties: readonly OverlayProperty[];
  readonly style: OverlayStyle;
  readonly provenance: Provenance;
  readonly tiles?: OverlayTiles;
  /** The licence of the published layer itself, as for DatasetInfo.Licence (ADR-0018). */
  readonly licence?: Licence;
}

export interface OverlayProperty {
  readonly id: string;
  readonly name: string;
  /** One of OverlayPropertyKind values. */
  readonly kind: OverlayPropertyKind;
  readonly unit?: string;
  readonly decimals?: number;
  /**
   * For a number: how good or bad a value is against a cited reference (a legal limit), as consecutive bands in
   * ascending order. The source of the reference goes in the overlay's notes.
   */
  readonly bands?: readonly ValueBand[];
  /**
   * Properties about one thing (one pollutant of a station) share a group; a feature's card leaves a group out when
   * none of its properties has a value for that feature.
   */
  readonly group?: string;
}

/** `date`: ISO 8601 date or date-time. */
export type OverlayPropertyKind = 'text' | 'number' | 'date' | 'url';

/**
 * How features differ on the map: by a category property (colour) and/or a numeric property (size). Measures lists
 * numeric properties the reader may colour features by instead of the categories. Ordered: the categories are classes
 * from least to most (population density), neither better nor worse: drawn light → dark on one neutral hue, as a
 * solid layer without outlines (a grid, ADR-0022). Null otherwise. Hue: a hue the layer's subject calls for, one of
 * OverlayHue ("green" for nature): the web app draws its categories in shades of that hue instead of the categorical
 * colours. Null otherwise.
 */
export interface OverlayStyle {
  readonly colorBy?: string;
  readonly categories?: readonly OverlayCategory[];
  readonly sizeBy?: string;
  readonly sizeDomain?: readonly [number, number];
  readonly measures?: readonly string[];
  readonly ordered?: boolean;
  readonly hue?: OverlayHue;
}

/**
 * A PMTiles archive of the overlay's features (ADR-0016), drawn instead of the GeoJSON file. Tiles hold one MVT layer
 * named Layer with `id`, `name` and the declared properties that have a value.
 */
export interface OverlayTiles {
  readonly path: string;
  readonly layer: string;
  readonly minZoom: number;
  readonly maxZoom: number;
}

/**
 * A period, starting with its four-digit year: `2024` (a year or a snapshot), `2024-Q2` (quarter), `2024-06` (month),
 * `2025-2026` (a school year).
 */
export type Period = string;

/** A CLDR plural category (https://cldr.unicode.org/index/cldr-spec/plural-rules). */
export type PluralCategory = 'zero' | 'one' | 'two' | 'few' | 'many' | 'other';

/** A GeoJSON Point. */
export interface PointGeometry {
  readonly type: 'Point';
  readonly coordinates: Position;
}

/** A GeoJSON Polygon. */
export interface PolygonGeometry {
  readonly type: 'Polygon';
  /** The exterior ring (counter-clockwise), then the holes (clockwise); each closed, with at least four positions. */
  readonly coordinates: readonly (readonly Position[])[];
}

/** [longitude, latitude] in degrees (EPSG:4326). */
export type Position = readonly [number, number];

export interface Provenance {
  readonly sourceUrls: readonly string[];
  readonly retrievedAt: string;
  readonly sourceUpdatedAt: string | null;
  readonly geographyEdition: string;
  readonly notes: readonly string[];
}

/** Root of the published catalog artifact (catalog.json). Schema documented in ARCHITECTURE_AND_DESIGN.md. */
export interface PublishedCatalog {
  readonly schemaVersion: number;
  readonly generatedAt: string;
  readonly countries: readonly CountryInfo[];
  readonly sources: readonly SourceInfo[];
  readonly datasets: readonly DatasetInfo[];
  readonly overlays?: readonly OverlayInfo[];
  /** Display names of the dataset and overlay categories (ADR-0029); absent in older catalogs. */
  readonly categories?: readonly CategoryInfo[];
  /**
   * The catalog's texts in other languages (ADR-0029): language code → English text as written in this catalog → that
   * text in the language. Every text field (names, descriptions, units, notes, flag and category labels…) is looked
   * up by its English value; a text without an entry is shown in English and reported in the build report. Absent
   * when no language has translations. English is the catalog itself.
   */
  readonly texts?: Readonly<Record<string, Readonly<Record<string, string>>>>;
}

/** `value`: The highest values of the latest period. */
export type RankingMode = 'value' | 'growth' | 'decline';

export interface SourceCheck {
  readonly kind: string;
  readonly id: string;
  /** The date the step's last build saw. */
  readonly built: string | null;
  /** The date the source gives now (null when the probe failed or the answer had none). */
  readonly live: string | null;
  readonly changed: string;
  /** Why the probe gave no date. */
  readonly error?: string;
}

export interface SourceInfo {
  readonly id: string;
  readonly name: string;
  readonly publisher: string;
  readonly url: string;
  readonly licence: Licence;
  readonly attribution: string;
}

export interface SourceVersion {
  /** SourceKinds. */
  readonly kind: string;
  /** The source's own name for it: CKAN package, Eurostat dataset code, TEMPO matrix code, or the URL. */
  readonly id: string;
  /** What a probe requests (the same metadata request the step made, or the file for a HEAD request). */
  readonly url: string;
  /** The source's own date as written (null: the answer had none). */
  readonly lastModified: string | null;
}

export interface StepFreshness {
  readonly checkedAt: string;
  /** FreshnessStates for the step as a whole. */
  readonly changed: string;
  /** Whether the step was rebuilt in that run. */
  readonly ran: boolean;
  /** Why it ran or not, in words. */
  readonly reason: string;
  readonly sources: readonly SourceCheck[];
}

export interface StepInputs {
  /** SHA-256 of the code, the geography and every source file the step read. */
  readonly hash: string;
  /** When the published files were made from these inputs (kept while they are unchanged). */
  readonly builtAt: string;
  /** The source files (as cached), so the next build can check them without downloading. */
  readonly files: readonly InputFile[];
}

export interface StepSources {
  /** One entry per source the step's files came from, deduplicated. */
  readonly versions: readonly SourceVersion[];
  /** Requests no source entry covers and that carry no date (a query, a page): their change cannot be seen. */
  readonly unprobed: number;
  /** Up to five of those URLs. */
  readonly unprobedExamples: readonly string[];
}

export type TemporalResolution = 'annual' | 'quarterly' | 'monthly' | 'snapshot';

/**
 * Values up to and including UpTo (above the previous band's bound) fall in this band; the last band has no bound.
 * Rating is one of BandRating values; Label says what the band means ("Meets the 2030 EU limit").
 */
export interface ValueBand {
  readonly upTo?: number;
  readonly rating: BandRating;
  readonly label: string;
}

/** `yyyyMMdd-<first 8 hex digits of the SHA-256 of the content>` (ADR-0009): unchanged content keeps its version. */
export type Version = string;

/** A four-digit year. */
export type Year = string;
