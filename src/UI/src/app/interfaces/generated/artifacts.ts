/**
 * The published artifacts' types, generated from the JSON Schemas in schema/ (ADR-0033) by scripts/generate-interfaces.mjs.
 * Do not edit: change Locatrix.Domain, run `dotnet run --project src/API/LocatrixApi/Locatrix.Cli -- schema` from
 * the repository root, then `npm run schema:types`. interfaces/contract.ts checks the hand-written interfaces against
 * these types.
 *
 * Roots: BoundaryFeatureCollection (boundaries.schema.json), BoundsFile (bounds.schema.json), BuildFreshness (build-freshness.schema.json), BuildInputs (build-inputs.schema.json), BuildStepIssues (build-report-issues.schema.json), BuildReport (build-report.schema.json), CatalogDescriptions (catalog-descriptions.schema.json), CatalogDetails (catalog-details.schema.json), CatalogTexts (catalog-texts.schema.json), PublishedCatalog (catalog.schema.json), PlaceCentresArtifact (centres.schema.json), ChangelogArtifact (changelog.schema.json), ChecksArtifact (checks.schema.json), ClustersArtifact (clusters.schema.json), ContentExamplesArtifact (content-examples.schema.json), CountryContentArtifact (content.schema.json), GeographyArtifact (entities.schema.json), GapsSeriesIndex (gaps-series-index.schema.json), GapsSeriesArtifact (gaps-series.schema.json), GeoCodesArtifact (geo-codes.schema.json), ItemsArtifact (items.schema.json), KnowledgeArtifact (knowledge.schema.json), LinksArtifact (links.schema.json), ObservationsManifest (observations-manifest.schema.json), ObservationsYearPart (observations-year.schema.json), ObservationsFile (observations.schema.json), OverlayFeatureCollection (overlay-features.schema.json), PeersArtifact (peers.schema.json), PlaceContents (place-contents.schema.json), PlaceArtifact (place.schema.json), RelationsContextArtifact (relations-context.schema.json), RelationsEarlierArtifact (relations-earlier.schema.json), RelationsArtifact (relations.schema.json), RepresentationArtifact (representation.schema.json), SearchIndexArtifact (search-index.schema.json), StandoutsArtifact (standouts.schema.json), TimetableStopsArtifact (timetable-stops.schema.json), TimetableTracks (timetable-tracks.schema.json), TimetableArtifact (timetable.schema.json), TransitFeedArtifact (transit-feed.schema.json), TransitIndexArtifact (transit-index.schema.json), TwinsArtifact (twins.schema.json).
 */

/**
 * `sum`: Additive measure: values may be summed up the hierarchy. `none`: Non-additive (rates, ratios, per-capita):
 * never summed.
 */
export type Aggregation = 'sum' | 'none';

/**
 * The credits a published observations file (single file, manifest and every yearly part), an overlay GeoJSON, a
 * boundary GeoJSON and `entities.json` carry as top-level members, before the data (ADR-0025, 2026-12-04 amendments;
 * ADR-0009 note): the same members, shape and English wording as the web app's JSON downloads (`jsonCredits` in
 * `core/data/download-credits.ts`). Optional for readers: files published before them have none, and readers ignore
 * members they do not know (RFC 7946 §6.1 foreign members in GeoJSON). Written in English, the catalog's language;
 * the web app localises a download (ADR-0029).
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

/**
 * An axis computed in the browser from two published indicators of one level (ADR-0092), labelled as computed with
 * its formula: `minus` = A − B (same unit), `over` = A ÷ B, `share` = A ÷ B × 100 (a part of a total).
 */
export interface AxisCombine {
  /** `minus`, `over` or `share`. */
  readonly op: AxisOp;
  /** The second indicator (B). */
  readonly with: ContentIndicator;
  /** B's period; null: the axis's own period. */
  readonly period?: string;
}

/**
 * The operations of a computed axis (AxisCombine.Op, ADR-0092). `minus`: A − B, both in one unit. `over`: A ÷ B.
 * `share`: A ÷ B × 100: A as a share of the total B.
 */
export type AxisOp = 'minus' | 'over' | 'share';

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

/**
 * The places of one level as polygons, with the contract's version and the level's credits as foreign members before
 * them.
 */
export interface BoundaryFeatureCollection {
  readonly type: 'FeatureCollection';
  readonly schemaVersion: SchemaVersion;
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
  readonly schemaVersion: SchemaVersion;
  readonly level: GeoLevel;
  /** Place id → its bounding box, rounded outwards. */
  readonly bounds: Readonly<Record<string, Bbox>>;
}

/**
 * `build-freshness.json` (contract 5): when `build --changed` last checked each step's sources, from the build report
 * written with it, so a page that shows only the dates need not load the report. Without the build's time, so a build
 * that checked nothing leaves it as it is.
 */
export interface BuildFreshness {
  /** The contract's version (ContractVersion.Current). */
  readonly schemaVersion: SchemaVersion;
  /** Step id → its StepFreshness.CheckedAt, in the report's order; a step never checked is not listed. */
  readonly checkedAt: Readonly<Record<string, string>>;
}

/**
 * The build report's sidecar, `build-inputs.json` (ADR-0038, 2026-12-04 amendment): every step's source files, which
 * the step fingerprints check against the raw cache. Published with the data and committed next to
 * `build-report.json`, but not read by the web app. Holds no time, so a build that keeps every step writes the same
 * bytes.
 */
export interface BuildInputs {
  /** The sidecar's own contract version (BuildInputs.CurrentSchemaVersion). */
  readonly schemaVersion: SchemaVersion;
  /** One entry per report step with a fingerprint, in the report's order. */
  readonly steps: readonly StepInputFiles[];
}

export interface BuildIssue {
  readonly severity: IssueSeverity;
  readonly code: string;
  readonly message: string;
  readonly context: string | null;
}

/** `build-report.json`: one step per geography, boundary level, dataset, overlay and product, with its issues. */
export interface BuildReport {
  /** The contract's version (ContractVersion.Current, ADR-0063); absent in reports written before it. */
  readonly schemaVersion: SchemaVersion;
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

/**
 * `build-report/<step id>.json`: every issue of one step that reported many (BuildStepResult.IssuesFile), in the
 * order the step reported them.
 */
export interface BuildStepIssues {
  /** The contract's version (ContractVersion.Current). */
  readonly schemaVersion: SchemaVersion;
  /** The step's id. */
  readonly id: string;
  /** The report's BuildReport.GeneratedAt: the file belongs to that report. */
  readonly generatedAt: string;
  readonly issues: readonly BuildIssue[];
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
  /**
   * The fingerprint of everything the step's files are made from (boundaries since ADR-0034, every step since
   * ADR-0038): a plain `build` keeps the published files of a step whose fingerprint is unchanged.
   */
  readonly inputs?: StepInputs;
  /**
   * Set when the step did not run in this build because its fingerprint was unchanged (ADR-0038): its published files
   * and catalog entry are the ones built at this time, kept as they were. Absent when the step ran.
   */
  readonly keptSince?: string;
  /** The last `build --changed` check of this step: when, what each source said, and whether it ran. */
  readonly freshness?: StepFreshness;
  /**
   * Set in the published report when the step reported many issues (ADR-0038, 2026-12-14 amendment on the report's
   * size): the file that lists them all, a BuildStepIssues (`build-report/<id>.json`, relative to the data folder).
   * BuildStepResult.Issues is then empty and BuildStepResult.IssueCounts counts them; the pipeline puts them back
   * when it reads the report. Absent when the issues are listed here.
   */
  readonly issuesFile?: string;
  /** With BuildStepResult.IssuesFile: how many issues of each severity and code it lists, errors first. */
  readonly issueCounts?: readonly IssueCount[];
}

/** A calendar date, `yyyy-MM-dd`. */
export type CalendarDate = string;

/**
 * `catalog-descriptions/<dataset id>.json` and `catalog-descriptions/<dataset id>.<language>.json` (ADR-0044, wave 15
 * amendment): one dataset's indicator descriptions, so a page that shows one description (Explore) loads a few
 * hundred bytes instead of `catalog-details.json`. The English file holds every description; a language's file only
 * the translations that differ from the English (possibly none). The details keep the descriptions too. Same
 * CatalogDescriptions.GeneratedAt as the catalog of its build.
 */
export interface CatalogDescriptions {
  /** The catalog's schema version (PublishedCatalog.CurrentSchemaVersion). */
  readonly schemaVersion: SchemaVersion;
  readonly generatedAt: string;
  /** The dataset whose indicators these describe. */
  readonly datasetId: string;
  /** The language of a translation file ("ro"); null for the catalog's own language (English). */
  readonly language: string | null;
  /** Indicator id → its description, sorted by id. */
  readonly descriptions: Readonly<Record<string, string>>;
}

/**
 * `catalog-details.json` (ADR-0044): the members of each dataset and overlay that only the dataset page, About, the
 * overlay card and Data operations read, and each indicator's description (2026-12-04 amendment; Explore reads it
 * from CatalogDescriptions since wave 15), kept out of the catalog every page loads. The web app loads it on first
 * need; its CatalogDetails.GeneratedAt equals the catalog's of the same build.
 */
export interface CatalogDetails {
  /** The catalog's schema version (PublishedCatalog.CurrentSchemaVersion). */
  readonly schemaVersion: SchemaVersion;
  readonly generatedAt: string;
  /** One entry per dataset of the catalog, in the catalog's order. */
  readonly datasets: readonly CatalogEntryDetails[];
  /** One entry per overlay of the catalog, in the catalog's order. */
  readonly overlays: readonly CatalogEntryDetails[];
}

/** A dataset's or overlay's details: its provenance's source URLs and notes, a dataset's indicator descriptions. */
export interface CatalogEntryDetails {
  /** The dataset or overlay id in the catalog. */
  readonly id: string;
  /** The files the build read (up to 20; a note says how many when there were more). */
  readonly sourceUrls: readonly string[];
  /** The source's and the build's notes on the values, in English (translated through CatalogTexts). */
  readonly notes: readonly string[];
  /**
   * A dataset's indicators with their descriptions, in the catalog's order (ADR-0044, 2026-12-04 amendment); absent
   * for an overlay.
   */
  readonly indicators?: readonly IndicatorDetails[];
}

/**
 * `catalog-texts/<language>.json` (part `core`) and `catalog-texts/<language>.details.json` (part `details`),
 * ADR-0044: the translation table of ADR-0029 for one language, split by the file whose texts it translates, so a
 * page that never opens details does not load their translations. Only the language's own build loads them; English
 * (the catalog's language) has none. A text of both files is in the core part only.
 */
export interface CatalogTexts {
  readonly schemaVersion: SchemaVersion;
  readonly generatedAt: string;
  /** The language code ("ro"). */
  readonly language: string;
  /** One of CatalogTextsPart values. */
  readonly part: CatalogTextsPart;
  /** English text as written in the catalog → that text in the language; only texts that differ. */
  readonly texts: Readonly<Record<string, string>>;
  /**
   * Part `core` only: how a count is written with its unit in the language (ADR-0029, optional per ADR-0070): English
   * unit as the catalog writes it ("units") → the language's CLDR plural category → the translated unit's form for it
   * (Romanian `{"one":"unitate","few":"unități","other":"de unități"}`: "1 unitate", "2 unități", "26 de unități"). A
   * unit without an entry is written with its translated text. Absent when none, and in older files.
   */
  readonly unitForms?: Readonly<Record<string, Readonly<Record<string, string>>>>;
}

/**
 * Which file's texts a CatalogTexts translates. `core`: The texts of `catalog.json`. `details`: The texts of
 * `catalog-details.json` not already in the core part.
 */
export type CatalogTextsPart = 'core' | 'details';

/** A dataset or overlay category (the `category` of a dataset or overlay) with its display name ("Demographics"). */
export interface CategoryInfo {
  readonly id: string;
  readonly name: string;
  /**
   * The id of the category this one sits under (ADR-0047); one level only, so a parent has no parent. Null for a
   * top-level category.
   */
  readonly parent?: string;
  /**
   * Category ids no longer used whose links (`?category=`) open this category (ADR-0047), as former place ids do
   * (ADR-0023). Null when none.
   */
  readonly aliases?: readonly string[];
}

/**
 * What changed in the published data, build by build: `changelog.json` (ADR-0034, 2026-12-04 amendment). The
 * publisher adds an entry whenever a dataset's or an overlay's version changes or it is added or removed; a failed or
 * stale step keeps its version and so adds nothing. Entries are kept, newest first.
 */
export interface ChangelogArtifact {
  /** The changelog's own contract version (ChangelogArtifact.CurrentSchemaVersion). */
  readonly schemaVersion: SchemaVersion;
  /** Every change recorded so far, newest first; one build's entries by kind, then id. */
  readonly entries: readonly ChangelogEntry[];
}

/**
 * What happened to a dataset or an overlay in a build. `added`: Published for the first time (or, seeded, published
 * in this version). `changed`: A new version: its content (values, features or credits) changed. `removed`: No longer
 * in the catalog.
 */
export type ChangelogChanges = 'added' | 'changed' | 'removed';

/** One dataset or overlay that was added, changed or removed by one build. */
export interface ChangelogEntry {
  /** The build's date (UTC); for a seeded entry the date of the version it names. */
  readonly date: CalendarDate;
  /** Whether a dataset or an overlay changed. */
  readonly kind: ChangelogKinds;
  /** The dataset's or overlay's id in the catalog. */
  readonly id: string;
  /** Added, changed (a new version) or removed. */
  readonly change: ChangelogChanges;
  /** The version published by this change; for a removal, the last version that was published. */
  readonly version: Version;
  /** The version this change replaced (changed only). */
  readonly previousVersion?: Version;
  /** Datasets: the number of values in Version. */
  readonly observationCount?: number;
  /** Datasets: the number of values in PreviousVersion. */
  readonly previousObservationCount?: number;
  /** Overlays: the number of features in Version. */
  readonly featureCount?: number;
  /** Overlays: the number of features in PreviousVersion. */
  readonly previousFeatureCount?: number;
  /**
   * True for the entries written when the file was first made: one "added" per published dataset and overlay, dated
   * from its version (the day its current content was first published), not from a record of when it was added.
   */
  readonly seeded?: boolean;
  /**
   * The id the entry was written under when the dataset or overlay has since been renamed (ADR-0063): Id is then its
   * current id, rewritten by a later build from the catalog's `formerIds`, so the entry links to what is published.
   * Absent when the entry was written under the current id.
   */
  readonly formerId?: string;
}

/** What a changelog entry is about. */
export type ChangelogKinds = 'dataset' | 'overlay';

/** One declared check and what it found. */
export interface CheckFinding {
  readonly id: string;
  readonly countryCode: string;
  readonly title: string;
  readonly description: string;
  /** The level compared (a level id of the country). */
  readonly level: string;
  /** The official source. */
  readonly a: CheckSide;
  /** The second source (OpenStreetMap, another agency). */
  readonly b: CheckSide;
  readonly summary: CheckSummary;
  /** The tests the declaration asked for, in its order. */
  readonly tests: readonly CheckTestResult[];
}

/** A place a test found, with the value on each side (null: no value on that side). */
export interface CheckPlace {
  readonly geoId: string;
  readonly a?: number;
  readonly b?: number;
}

/**
 * `checks.json` (ADR-0042): the two-source checks of the build, each comparing an official count with a second source
 * for the same thing per place. Findings, never values of a place: not ranked, not coloured better or worse.
 */
export interface ChecksArtifact {
  readonly schemaVersion: SchemaVersion;
  readonly generatedAt: string;
  readonly findings: readonly CheckFinding[];
  /** The sources of every compared indicator (ADR-0025); null in files written before credits. */
  readonly credits?: ArtifactCredits;
  /** Translations of the findings' texts, as the catalog's (ADR-0029): language → English → text. */
  readonly texts?: Readonly<Record<string, Readonly<Record<string, string>>>>;
}

/** One side of a check: the indicator and the period compared (each side's latest, named). */
export interface CheckSide {
  readonly datasetId: string;
  readonly indicatorId: string;
  readonly period: string;
  /**
   * Further indicators of the same dataset added to IndicatorId per place (OpenStreetMap's schools and kindergartens
   * against the ministry's units, which count both); null when the side is one indicator.
   */
  readonly plus?: readonly string[];
}

export interface CheckSummary {
  readonly totalA: number;
  readonly totalB: number;
  /** Places with a value on both sides. */
  readonly placesWithBoth: number;
  /** Of those, places where both values are equal. */
  readonly placesAgreeing: number;
  /** For information only (the reading is agreement, not correlation); null below 3 places. */
  readonly pearsonR?: number;
}

/** A test's result: how many places, and each with both values. */
export interface CheckTestResult {
  /** One of CheckTests values. */
  readonly test: CheckTests;
  readonly count: number;
  readonly places: readonly CheckPlace[];
}

/**
 * `b-above-a`: B counts more than A (for OSM against an official list: points that may be stale). `a-only`: A has
 * some, B has none. `b-only`: B has some, A has none.
 */
export type CheckTests = 'b-above-a' | 'a-only' | 'b-only';

/**
 * A cited value an indicator is measured against (ADR-0057): a target or a limit from a law, a plan or an
 * international body, in the indicator's unit. Only on an indicator with a direction and aggregation none.
 */
export interface CitedReference {
  /** The target or limit, in the indicator's unit. */
  readonly value: number;
  /** What it is, in English ("EU 2030 target"); an EU-wide target says so. */
  readonly label: string;
  /** The act or document, by name and number ("Council Resolution 2021/C 66/01"). */
  readonly citation: string;
  /** Where the citation can be read. */
  readonly url: string;
  /** The first year the target or limit applies; before it, the worse side is never red. Null: in force. */
  readonly inForceFrom?: number;
}

/** Global Moran's I of one indicator at one period over the places of the level. */
export interface ClusterIndicator {
  readonly datasetId: string;
  readonly indicatorId: string;
  readonly period: Period;
  /** Places with a value and at least one neighbour with a value (the places the statistic counts). */
  readonly n: number;
  /** Moran's I with row-standardised weights over the N places, four decimals. */
  readonly moransI: number;
  /** (I − E[I]) / √Var[I] under the normality assumption (ADR-0086), two decimals. */
  readonly zScore: number;
  /** Two-sided p-value of ZScore under the standard normal, four decimals. */
  readonly pValue: number;
}

/**
 * `clusters/<CC>/<level>.json` (ADR-0086): which places of a level touch which (queen contiguity: two places are
 * neighbours when their boundaries share at least one point), and, for every indicator the build tests, how much
 * alike neighbouring places are (global Moran's I with row-standardised weights). The web app computes the local
 * clusters of one indicator from the same neighbours. A finding about places, never a cause or a verdict.
 */
export interface ClustersArtifact {
  readonly schemaVersion: SchemaVersion;
  readonly generatedAt: string;
  /** The country's ISO code. */
  readonly countryCode: string;
  /** A level id of the country. */
  readonly level: GeoLevel;
  /** How neighbours are found: `queen` (a shared boundary point is enough). */
  readonly contiguity: string;
  /** Every place of the level, sorted by id; ClustersArtifact.Neighbours refers to places by their index here. */
  readonly ids: readonly string[];
  /**
   * Per place (same order as ClustersArtifact.Ids), the indexes of its neighbours, ascending; empty for a place that
   * touches none.
   */
  readonly neighbours: readonly (readonly number[])[];
  /** Places that touch no other place of the level (left out of every statistic, counted here). */
  readonly islands: number;
  /** Global Moran's I of every tested indicator at its latest period, most alike first (by z-score). */
  readonly indicators: readonly ClusterIndicator[];
  /** The sources of the boundaries and of every indicator listed (ADR-0025). */
  readonly credits?: ArtifactCredits;
}

/**
 * A ready-made view of the Neighbours tab (ADR-0145): one indicator at a level, are neighbouring places alike?
 * Opening it sets `clind`, `cllevel` and `clperiod`. Ask and point: the texts never state a result or a number.
 */
export interface ClustersExample {
  /** Stable kebab-case id (keys and test names, never shown). */
  readonly id: string;
  /** Short title of the card; may be pointed, never states a result. */
  readonly title: string;
  /** The question the view answers, one sentence. */
  readonly question: string;
  /** The indicator (never categorical). */
  readonly indicator: ContentIndicator;
  /** The level whose places are compared with their neighbours. */
  readonly level: GeoLevel;
  /** What to look for on the map. */
  readonly lookFor: string;
  /** What it is about (one of CorrelationThemes); null: "Other". */
  readonly theme?: CorrelationTheme;
  /** One of the dataset's periods; null: the latest. */
  readonly period?: Period;
  /** Caveats of this example (the tab adds the general ones); null: none. */
  readonly caveats?: readonly string[];
}

export type CommercialUse = 'allowed' | 'not-allowed' | 'unconfirmed';

/** An electoral constituency of a legislature. */
export interface Constituency {
  /** The constituency's number as the chamber shows it ("nr.13"). */
  readonly number: number;
  /** Its name as the chamber writes it. */
  readonly name: string;
  /**
   * The id of the place it is (a county), matched by name against the country's geography; null for a constituency
   * that is no place of the geography (the diaspora).
   */
  readonly placeId?: string;
  /** The members elected, in the chamber's order; a member who left keeps the place. */
  readonly members: readonly RepresentationMember[];
}

/** An indicator at one of its dataset's periods. */
export interface ContentAxis {
  readonly ref: ContentIndicator;
  readonly period: Period;
  /** The axis is computed from this indicator and a second one (ADR-0092); null: the published values. */
  readonly combine?: AxisCombine;
}

/**
 * A key event of the country's history that a time chart marks (ADR-0093): joining an alliance, a union, a
 * border-free area. A date, not a value: drawn as a dotted line at the period that holds it, with its icon, and named
 * with its source. Each one cites an official page that states the date.
 */
export interface ContentEvent {
  /** Stable kebab-case id (keys and test names, never shown). */
  readonly id: string;
  /** The day it took effect, `yyyy-MM-dd`. */
  readonly date: string;
  /** What happened, short ("Joined NATO"), in every catalog language. */
  readonly label: Readonly<Record<string, string>>;
  /** A Material Symbols name the web app knows; another name shows its generic event icon. */
  readonly icon: string;
  /** Who states the date ("NATO", "European Union"). */
  readonly sourceName: string;
  /** The official page that states the date (https). */
  readonly sourceUrl: string;
}

/**
 * `content/<CC>.examples.<language>.json`: the example questions of Analytics in one language (ADR-0065), loaded by
 * the Analytics tabs with examples only. Each is a starting view of published indicators; the texts ask and point,
 * they never state a result or a number.
 */
export interface ContentExamplesArtifact {
  readonly schemaVersion: number;
  /** As CountryContentArtifact.Version. */
  readonly version: Version;
  /** The country the file belongs to. */
  readonly countryCode: string;
  /** The language of every text in the file (a catalog language code: `en`, `ro`). */
  readonly language: string;
  /** The correlation tabs' examples (2D, or 3D with a third indicator), in gallery order. */
  readonly correlations: readonly CorrelationExample[];
  /** The Groups tab's examples, in order. */
  readonly groups: readonly GroupsExample[];
  /**
   * The Gaps tab's examples, in order (wave 21): an additive optional member of contract v4 (ADR-0070), so a reader
   * treats its absence as none; null (left out) when the country has no Gaps examples file.
   */
  readonly gaps?: readonly GapsExample[];
  /** The Neighbours tab's examples (ADR-0145), in order; optional as Gaps is. */
  readonly clusters?: readonly ClustersExample[];
  /** The Stand-outs tab's examples (ADR-0145), in order; optional as Gaps is. */
  readonly standouts?: readonly StandoutsExample[];
  /** The Relations tab's examples (ADR-0145), in order; optional as Gaps is. */
  readonly relations?: readonly RelationsExample[];
  /** The Distance tab's examples (ADR-0146), in order; optional as Gaps is. */
  readonly distances?: readonly DistancesExample[];
}

/** One figure of a ContentView. */
export interface ContentFigure {
  /** Kebab-case id, once per view. */
  readonly id: string;
  /**
   * The published indicators it is made of, in order (the view says how it uses more than one); empty for a figure
   * made of the points of its Layers.
   */
  readonly refs: readonly ContentIndicator[];
  /** What it is called here, when the indicator's own name does not do; null: that name. */
  readonly label?: Readonly<Record<string, string>>;
  /** A Material Symbols name the app knows. */
  readonly icon?: string;
  /** The question or part of the view it belongs to. */
  readonly group?: string;
  /** How it is compared (a condition of Find: `gt`, `lt`). */
  readonly op?: string;
  /** The number it is compared with, or another setting the view names. */
  readonly number?: number;
  /** The start of what it covers (an age, a year). */
  readonly from?: number;
  /** The end of what it covers; null with From: and over. */
  readonly to?: number;
  /** Its other words, by key (`zero`, `none`, `note`), in every catalog language. */
  readonly texts?: Readonly<Record<string, Readonly<Record<string, string>>>>;
  /** The map layers (overlay ids) that show where the things it counts are. */
  readonly layers?: readonly string[];
  /** Layers made from a timetable, which have no overlay id (ContentSchedules). */
  readonly scheduled?: readonly string[];
  /** Ids of the catalog's live layers it names (ADR-0050). */
  readonly live?: readonly string[];
  /** The places its chart opens with (ADR-0145): geography ids, at most six; null: the country. */
  readonly places?: readonly string[];
  /** True: the other places of their level are drawn grey behind them (ADR-0145). */
  readonly others?: boolean;
}

/** A published indicator of a published dataset. */
export interface ContentIndicator {
  readonly datasetId: string;
  readonly indicatorId: string;
}

/** A dashboard stat tile: the national value of an indicator and its change. */
export interface ContentKpi {
  readonly ref: ContentIndicator;
  /** The tile's title. */
  readonly label: Readonly<Record<string, string>>;
  /** A Material Symbols name the web app knows; another name shows its generic chart icon. */
  readonly icon: string;
  /** Compare with the value this many periods earlier. */
  readonly lag: number;
}

/** A dashboard ranking. */
export interface ContentRanking {
  readonly ref: ContentIndicator;
  /** The ranking's title. */
  readonly title: Readonly<Record<string, string>>;
  /** One of the `RankingMode` values: value, growth, decline. */
  readonly mode: RankingMode;
  /** For growth and decline: the number of periods between the compared values. */
  readonly lag?: number;
}

/**
 * What a written view of the app is filled with in one country (ADR-0104): "What is here", the local budget's hundred
 * lei. The app knows the view by its id and knows how it reads its figures; the country says which published
 * indicators they are and how its sources are named. Never a value: every number comes from the datasets.
 */
export interface ContentView {
  /** Kebab-case id the app knows the view by ("what-is-here"). */
  readonly id: string;
  /** Its figures, in order. */
  readonly figures: readonly ContentFigure[];
  /** Words only this country can give (who counts what), by key, in every catalog language; null: none. */
  readonly texts?: Readonly<Record<string, Readonly<Record<string, string>>>>;
}

/**
 * A ready-made correlation: opening it sets both axes (a third in 3D), their periods and the level, as a shared link
 * does.
 */
export interface CorrelationExample {
  /** Stable kebab-case id (keys and test names, never shown). */
  readonly id: string;
  /** Short title of the card. */
  readonly title: string;
  /** The question the scatter answers, one sentence. */
  readonly question: string;
  readonly x: ContentAxis;
  readonly y: ContentAxis;
  /** The level whose places are correlated. */
  readonly level: GeoLevel;
  /** What to look for in the chart. */
  readonly lookFor: string;
  /** What it is about, for the gallery's filter (one of the web app's themes); null: "Other". */
  readonly theme?: CorrelationTheme;
  /** The third indicator, for the 3D tab; null: a 2D example. */
  readonly z?: ContentAxis;
  /** Y shows the % change from this earlier period of its dataset to its own (ADR-0030); null: the published values. */
  readonly yFrom?: string;
  /**
   * `identity`: X and Y count the same thing from two sources, so the chart draws y = x instead of the trend line;
   * null: the trend line.
   */
  readonly line?: CorrelationLine;
  /** Caveats of this pair (the panel adds the general ones); null: none. */
  readonly caveats?: readonly string[];
  /** X shows the % change from this earlier period of its dataset to its own (ADR-0030); null: the published values. */
  readonly xFrom?: string;
}

/**
 * The lines a CorrelationExample may draw instead of the trend line. `identity`: y = x: two sources counting the same
 * thing.
 */
export type CorrelationLine = 'identity';

/**
 * The themes of the correlation examples, in the order the web app's filter shows them (`CORRELATION_THEMES`).
 * `hard-questions`: Pointed questions about money, need and fairness; the texts ask and point.
 */
export type CorrelationTheme =
  | 'people'
  | 'health'
  | 'education'
  | 'economy'
  | 'public-money'
  | 'housing-environment'
  | 'safety-justice'
  | 'civic'
  | 'two-sources'
  | 'hard-questions';

/**
 * One record a count was made of (ADR-0083): a museum of the museum guide, a school mapped in OpenStreetMap, an
 * investment objective. Published in `datasets/<id>/items.json` so a count can say which ones it counted. Only what
 * the source publishes, as it writes it. Names are those of institutions, establishments, companies, projects or
 * monuments, never a person's (owner, 2026-12-11): a record whose name is a person's has no name.
 */
export interface CountedItem {
  /** The record's name as the source writes it; null when the source gives none or it is a person's. */
  readonly name?: string;
  /**
   * More of the record, by field id (ItemFields): its type, address, date and so on, as the source writes them. Null
   * when there are none.
   */
  readonly fields?: Readonly<Partial<Record<ItemField, string>>>;
  /** A link to the record at its source (an OpenStreetMap element, a Wikidata item); null when none. */
  readonly url?: string;
  /** The source's own identifier or code of the record; null when it has none. */
  readonly ref?: string;
  /**
   * How much the record adds to the count, when that is not 1: the rooms of an establishment counted in rooms, a
   * station's train calls. Null means 1.
   */
  readonly weight?: number;
}

/** A published count, by its dataset and indicator ids. */
export interface CountRef {
  /** The dataset id. */
  readonly dataset: string;
  /** The indicator id in that dataset. */
  readonly indicator: string;
}

/**
 * `content/<CC>.json`: a country's dashboard and level words, read by the dashboard and every page that names a
 * level. Small: the example questions are in their own file (CountryContentArtifact.Examples), loaded by Analytics
 * only.
 */
export interface CountryContentArtifact {
  readonly schemaVersion: number;
  /** `yyyyMMdd-<first 8 hex digits of the SHA-256 of the content>`; unchanged content keeps its version. */
  readonly version: Version;
  /** The country the file belongs to. */
  readonly countryCode: string;
  /** BCP 47 locale whose order sorts the country's place names ("ro" puts "Ș" after "S"); null: the default order. */
  readonly collation?: string;
  /** Level id → its plural ("Counties") for counts and table labels; a level without one uses the catalog's plural. */
  readonly levelPlurals: Readonly<Partial<Record<GeoLevel, Readonly<Record<string, string>>>>>;
  /**
   * Level id → how the dashboard's coverage line counts the level's places ("municipalities (UAT)"); a level without
   * one uses its plural in lower case.
   */
  readonly coverageLabels?: Readonly<Partial<Record<GeoLevel, Readonly<Record<string, string>>>>>;
  /** The dashboard's stat tiles, in order. */
  readonly kpis: readonly ContentKpi[];
  /** The dashboard's rankings of the coarsest level with boundaries, in order. */
  readonly rankings: readonly ContentRanking[];
  /**
   * Language code → the country's example questions in that language (`content/<CC>.examples.<language>.json`,
   * ADR-0065), one per catalog language, English always; null when none are published. A reader without its
   * language's file reads the English one.
   */
  readonly examples?: Readonly<Record<string, string>>;
  /**
   * The country's key events, oldest first (ADR-0093): every time chart marks the period that holds one. An additive
   * optional member of contract v4 (ADR-0070): null (left out) when the country has no events file.
   */
  readonly events?: readonly ContentEvent[];
  /**
   * Which published figures the app's written views use in this country, and their words (ADR-0104), by id. An
   * additive optional member (ADR-0070): null when the country has no view files; a view that is absent is not shown.
   */
  readonly views?: readonly ContentView[];
}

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
  readonly places?: PlaceFiles;
  /** Path of the country's `representation/<CC>.json` (ADR-0048); absent when none is published. */
  readonly representation?: string;
  /** Path of the country's `timetables/<CC>.json` (ADR-0051); absent when none is published. */
  readonly timetable?: string;
  /**
   * Path of the country's `content/<CC>.json` (ADR-0063: dashboard, level words, examples); absent when none is
   * published.
   */
  readonly content?: string;
  /**
   * Path of the country's `transit/<CC>/index.json` (ADR-0074: scheduled city transit, one file per feed); absent
   * when none is published (an additive optional member, ADR-0070).
   */
  readonly transit?: string;
  /**
   * Path of the country's `search/<CC>/features.json` (ADR-0075: the named features of its point overlays); absent
   * when none is published (an additive optional member, ADR-0070).
   */
  readonly searchIndex?: string;
  /**
   * Path of the country's `timetable-stops/<CC>.json`: which places, at every level, hold a stop of the published
   * rail timetable or city transit feeds (TimetableStopsArtifact); absent when none is published (an additive
   * optional member, ADR-0070).
   */
  readonly timetableStops?: string;
  /** Path of the country's `geo/<CC>/codes.json`: its places' codes in other registers (GeoCodesArtifact). */
  readonly codesPath?: string;
  /**
   * Path of the country's `knowledge/<CC>.json` (ADR-0100: its indicators' concepts, how they connect, its themes);
   * absent when none is published (an additive optional member, ADR-0070).
   */
  readonly knowledge?: string;
  /**
   * The country's `geo/<CC>/centres.json` (ADR-0105: the point of each lowest-level place that its residents live
   * closest to, which distances between places are measured from); absent when none is published (an additive
   * optional member, ADR-0070).
   */
  readonly centres?: PlaceCentresFile;
  /**
   * Path of the country's `timetables/<CC>.tracks.json` (ADR-0110: the railway track its scheduled trains run on,
   * under the ODbL); absent when none is published (an additive optional member, ADR-0070).
   */
  readonly timetableTracks?: string;
}

export interface CreditContent {
  /**
   * What the entry is: `dataset`, `overlay` or `boundaries` (the download's `CreditPart.kind`; a boundary entry's id
   * is the level), or `geography` (`entities.json`; its id is the country code).
   */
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

/**
 * What a credits entry is: the web app's `CreditPart.kind` (`dataset`, `overlay`, `boundaries` with the level as id),
 * or `geography` (`entities.json`, the country code as id).
 */
export type CreditContentType = 'dataset' | 'overlay' | 'boundaries' | 'geography';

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
  /**
   * The ids the dataset was published under before (ADR-0063, as places' former ids in ADR-0023): links naming one
   * still open it, the web app rewriting them to Id. Null (omitted) when it has none.
   */
  readonly formerIds?: readonly string[];
  /**
   * The records the dataset's counts are made of (ADR-0083: which museums, which schools), published beside its
   * observations; null (omitted) when the source publishes only the numbers.
   */
  readonly items?: DatasetItems;
}

/**
 * Where a dataset's records are published (ADR-0083): the catalog entry's `items`, absent when the dataset has none
 * (a count whose source publishes only the number). The records are split into one file per indicator and part, so a
 * click loads only what one place needs: a part is the parent of the finest places with records (a town's county) or,
 * for records given at a coarser level, that place itself.
 */
export interface DatasetItems {
  /** The folder, relative to the catalog: `datasets/<id>/items/`; a part's file is `<Path><indicator>.<part>.json`. */
  readonly path: string;
  /** The indicators whose values the records make up, in the dataset's order. */
  readonly indicators: readonly string[];
  /** How many records the files hold in all. */
  readonly count: number;
  /** For each indicator, the ids of the parts it has a file for, sorted. */
  readonly parts: Readonly<Record<string, readonly string[]>>;
}

/**
 * `partial`: Published, but some source rows could not be used (see build report). `stale`: The latest build failed;
 * the previously published version is still served.
 */
export type DatasetStatus = 'published' | 'partial' | 'stale' | 'failed';

/**
 * A ready-made view of the Distance tab (ADR-0146): one indicator by distance from the nearest large city, at two
 * periods or as the change between them. Opening it sets `diind`, `difrom`, `diperiod` and `dishow`. Ask and point:
 * the texts never state a result or a number.
 */
export interface DistancesExample {
  /** Stable kebab-case id (keys and test names, never shown). */
  readonly id: string;
  /** Short title of the card; may be pointed, never states a result. */
  readonly title: string;
  /** The question the view answers, one sentence. */
  readonly question: string;
  /** The indicator (ranked: never sensitive or categorical, ADR-0048), at the level the distances have. */
  readonly indicator: ContentIndicator;
  /** What to look for along the distance. */
  readonly lookFor: string;
  /** What it is about (one of CorrelationThemes); null: "Other". */
  readonly theme?: CorrelationTheme;
  /** The later period; null: the latest. */
  readonly period?: Period;
  /** The earlier period drawn beside it, before DistancesExample.Period; null: one period only. */
  readonly from?: Period;
  /** One of DistanceShows; `change` needs DistancesExample.From; null: the values. */
  readonly show?: DistanceShow;
  /** Caveats of this example (the tab adds the general ones); null: none. */
  readonly caveats?: readonly string[];
}

/**
 * What a DistancesExample draws (the web app's `dishow`). `values`: The values at each period. `change`: Each place's
 * % change between the two periods.
 */
export type DistanceShow = 'values' | 'change';

/**
 * How a GapsExample shows the change to the latest period (the web app's `gapchange`). `diff`: The difference. `pct`:
 * The % change.
 */
export type GapsChange = 'diff' | 'pct';

/**
 * A ready-made view of the Gaps tab (wave 21, ADR-0070): how far apart the places of one level are on one ranked
 * indicator at every period, and optionally whether the places behind caught up. Opening it sets the tab's state as a
 * shared link does (`gapind`, `gaplevel`, `gapmeasure`, `gapperiod`, `gapcatch`, `gapfrom`, `gapchange`); a member
 * left out keeps the tab's default. Ask and point: the texts never state a result or a number.
 */
export interface GapsExample {
  /** Stable kebab-case id (keys and test names, never shown). */
  readonly id: string;
  /** Short title of the card; may be pointed, never states a result. */
  readonly title: string;
  /** The question the view answers, one sentence. */
  readonly question: string;
  /** The indicator (ranked: never sensitive or categorical, ADR-0048); every period of it is read. */
  readonly indicator: ContentIndicator;
  /** The level whose places are compared. */
  readonly level: GeoLevel;
  /** What to look for in the view. */
  readonly lookFor: string;
  /** What it is about (one of CorrelationThemes); null: "Other". */
  readonly theme?: CorrelationTheme;
  /** The measure drawn over time (one of GapsMeasures); null: the first the indicator allows. */
  readonly measure?: GapsMeasure;
  /** The Lorenz curve's period, one of the dataset's; null: the latest. */
  readonly period?: Period;
  /** True: opens with "Did the places behind catch up?" open; null: closed. */
  readonly catchUp?: boolean;
  /**
   * The catching-up start period, one of the dataset's but its latest; only with GapsExample.CatchUp; null: the
   * earliest.
   */
  readonly from?: Period;
  /**
   * The change to the latest period (one of GapsChanges); only with GapsExample.CatchUp; null: as the indicator's
   * change views do.
   */
  readonly change?: GapsChange;
  /** Caveats of this example (the tab adds the general ones); null: none. */
  readonly caveats?: readonly string[];
}

/** A fifth of the places: how many, and their values' mean and median. */
export interface GapsFifth {
  readonly count: number;
  readonly mean: number;
  readonly median: number;
}

/**
 * The measures a GapsExample may draw over time (the web app's `gapmeasure`). `gini`: The Gini coefficient. `cv`: The
 * coefficient of variation. `ratio`: The top fifth's mean ÷ the bottom fifth's. `gap`: The top fifth's mean − the
 * bottom fifth's. `sd`: The standard deviation.
 */
export type GapsMeasure = 'gini' | 'cv' | 'ratio' | 'gap' | 'sd';

/** The spread of one period's values over the places of the level (coverage gaps left out). */
export interface GapsPeriod {
  readonly period: Period;
  /** Places with a value. */
  readonly n: number;
  /** The places' mean; absent with no place. */
  readonly mean?: number;
  /** The population standard deviation (divides by n); absent with no place. */
  readonly sd?: number;
  /** Gini of the values; absent under 2 places, with a value below 0 or a sum of 0. */
  readonly gini?: number;
  /** The bottom fifth by value (⌊n/5⌋ places, ties by id); absent under 5 places. */
  readonly bottom?: GapsFifth;
  /** The top fifth; absent under 5 places. */
  readonly top?: GapsFifth;
  /** Values below 0; absent when none. */
  readonly negatives?: number;
  /**
   * The first flag code (ordinal order) of the period's values, coverage gaps included, that the catalog marks as a
   * series break; absent when none.
   */
  readonly breakFlag?: string;
  /**
   * For a rate, the measures weighted by the population of the period's year (as the Gaps tab's "Weight by
   * population" computes them, ADR-0070); absent for other indicators and for a period with no population of its
   * year.
   */
  readonly weighted?: GapsWeighted;
}

/**
 * A population the rates of a file are weighted by: a catalog indicator with a population concept (ADR-0057). A
 * reader uses the weighted measures only when it would pick the same population, version and period itself; otherwise
 * it computes them from every period's values.
 */
export interface GapsPopulation {
  readonly datasetId: string;
  readonly datasetVersion: string;
  readonly indicatorId: string;
}

/**
 * `gaps/<CC>/<level>/<dataset id>.json`: for every ranked indicator of a dataset (not sensitive, not categorical,
 * ADR-0048) and every period it has at the level, the spread of the places' values, each place counted once, computed
 * as the web app's Gaps tab computes it (`shared/analytics/inequality.ts`; a shared fixture pins both). Values the
 * catalog flags as coverage gaps are left out (ADR-0027). Measures that need a ratio basis (the coefficient of
 * variation, the ratio of the fifths) are left to the reader, which knows the indicator's basis; Gini is given
 * wherever it is defined. No generation time, so an unchanged file keeps its bytes and hash.
 */
export interface GapsSeriesArtifact {
  readonly schemaVersion: SchemaVersion;
  /** The country's ISO code. */
  readonly countryCode: string;
  /** A level id of the country. */
  readonly level: GeoLevel;
  readonly datasetId: string;
  /** The dataset version the measures were computed from. */
  readonly datasetVersion: Version;
  /** The dataset's ranked indicators with a period at the level, by id. */
  readonly indicators: readonly GapsSeriesIndicator[];
  /** The dataset's sources (ADR-0025). */
  readonly credits?: ArtifactCredits;
  /**
   * The populations the rates are weighted by (GapsPeriod.Weighted points into this list); absent when no period is
   * weighted.
   */
  readonly populations?: readonly GapsPopulation[];
}

/** One dataset's measures at one level. */
export interface GapsSeriesFile {
  readonly datasetId: string;
  /**
   * The dataset version the measures were computed from; a reader uses the file only when the catalog's version is
   * the same.
   */
  readonly datasetVersion: Version;
  readonly level: GeoLevel;
  /** The file's path, relative to the data root: `gaps/<CC>/<level>/<dataset id>.json`. */
  readonly path: string;
  /**
   * The first 8 hex characters of the SHA-256 of the file's bytes: a reader appends it to the path so a changed file
   * is fetched anew.
   */
  readonly hash: string;
  /** Indicators in the file. */
  readonly indicators: number;
}

/**
 * `gaps/<CC>/index.json` (wave F3, plan question 4): which datasets have their Gaps measures over time published, one
 * file per dataset and level. Only datasets published per year are listed (ADR-0009): the Analytics "Gaps" tab reads
 * a listed file for its line over time instead of every yearly file, and still loads the observations of the period
 * it shows. A dataset or level not listed, or listed for another dataset version, is read as before. New in contract
 * 4 as an additive kind (ADR-0070): absent means none.
 */
export interface GapsSeriesIndex {
  readonly schemaVersion: SchemaVersion;
  readonly generatedAt: string;
  /** The country's ISO code. */
  readonly countryCode: string;
  /** The fewest places a level has to be listed (as the tab's fifths need). */
  readonly minPlaces: number;
  /** Every file, by dataset id then level. */
  readonly files: readonly GapsSeriesFile[];
}

/** One indicator's measures, period by period. */
export interface GapsSeriesIndicator {
  readonly indicatorId: string;
  /** Every period the dataset lists for the indicator at the level, earliest first. */
  readonly periods: readonly GapsPeriod[];
  /** Places with a coverage-gap value (ADR-0027) at one period at least, counted once; absent when none. */
  readonly gapPlaces?: number;
  /**
   * The coverage-gap flag codes those values carry (the catalog's labels say what they mean), sorted; absent when
   * none.
   */
  readonly gapFlags?: readonly string[];
  /**
   * Rates weighted by population: the places with a value but no population above 0 at one weighted period at least,
   * counted once; absent when the indicator is not weighted.
   */
  readonly withoutWeight?: number;
}

/** One period's measures with each place counted by its population (fifths still count places). */
export interface GapsWeighted {
  /** The index of the population in GapsSeriesArtifact.Populations. */
  readonly population: number;
  /** The population's period: the same as the rate's, else the latest of the same year. */
  readonly populationPeriod: string;
  /** Places counted: a value and a population above 0. */
  readonly n: number;
  /** Places with a value but no population above 0, left out. */
  readonly withoutWeight: number;
  /** Σ wx ÷ Σ w; absent with no place counted. */
  readonly mean?: number;
  /** The weighted standard deviation ÷ the weighted mean; absent under 2 places, a value below 0 or a mean ≤ 0. */
  readonly cv?: number;
  /** The population-weighted Gini; absent under 2 places, a value below 0 or Σ wx of 0. */
  readonly gini?: number;
}

/**
 * One code of a place in a named scheme (ADR-0063): `{"scheme": "nuts", "value": "RO121"}`. A place's codes are
 * listed in the order its country pack declares the schemes (`ICountryPack.CodeSchemes`), only the schemes it has a
 * value in, each once.
 */
export interface GeoCode {
  /** The code's scheme: the country's own local register (declared by its pack) or a shared one of GeoCodeSchemes. */
  readonly scheme: GeoCodeScheme;
  /** The code, as the register writes it. */
  readonly value: string;
}

/**
 * The codes of a country's places in other registers: `geo/<CC>/codes.json` (contract 5; before, each place of
 * `entities.json` carried its own).
 */
export interface GeoCodesArtifact {
  /** The contract's version (ContractVersion.Current, ADR-0063). */
  readonly schemaVersion: SchemaVersion;
  /** The country's ISO code. */
  readonly countryCode: string;
  /** The edition of the national register, as in `entities.json`. */
  readonly edition: string;
  /** The address of the register file read. */
  readonly source: string;
  /** Every required attribution of the register's sources, each once, joined with " · ". */
  readonly attribution: string;
  /** The file's own licence; null: each source's licence applies. */
  readonly licence?: LicenceRef;
  /** Each source of the register once. */
  readonly sources: readonly CreditSource[];
  /** What the file holds: one entry of type `geography`, the country's code. */
  readonly contents: readonly CreditContent[];
  /** The data disclaimer the web app shows and writes into every download. */
  readonly disclaimer: string;
  /** Every place of `entities.json`, in its order; one without codes has an empty list. */
  readonly places: readonly PlaceCodes[];
}

/**
 * A code scheme id, lower case words joined by hyphens: a shared one (`nuts`, `lau`, `county-code`, `ocha-pcode`) or
 * the country's local register, declared by its pack (ADR-0063).
 */
export type GeoCodeScheme = string;

/**
 * Published geography reference artifact (geo/<CC>/entities.json). Its credits come after the ids and before the
 * entities, in the shape of the other published files (ADR-0025, 2026-12-04 amendments).
 */
export interface GeographyArtifact {
  /** The contract's version (ContractVersion.Current, ADR-0063). */
  readonly schemaVersion: SchemaVersion;
  /** The country's ISO code. */
  readonly countryCode: string;
  /** The edition of the national register the entities come from (e.g. "SIRUTA 2026-S1"). */
  readonly edition: string;
  /** The address of the register file read. */
  readonly source: string;
  /** Every required attribution of the register's sources, each once, joined with " · ". */
  readonly attribution: string;
  /** The file's own licence; null: each source's licence applies. */
  readonly licence?: LicenceRef;
  /** Each source of the register once. */
  readonly sources: readonly CreditSource[];
  /** What the file holds: one entry of type `geography`, the country's code. */
  readonly contents: readonly CreditContent[];
  /** The data disclaimer the web app shows and writes into every download. */
  readonly disclaimer: string;
  /** The places, coarse levels first. */
  readonly entities: readonly GeoPlace[];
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

/**
 * A place as `entities.json` publishes it: a GeoEntity without its codes, which are in the country's `codes.json`
 * (GeoCodesArtifact, contract 5), because every page loads the places and none shows the codes.
 */
export interface GeoPlace {
  readonly id: string;
  readonly countryCode: string;
  readonly level: GeoLevel;
  readonly name: string;
  readonly parentId?: string;
  readonly kind?: string;
  readonly urban?: boolean;
  /** As GeoEntity.FormerIds. */
  readonly formerIds?: readonly string[];
  /** As GeoEntity.MemberOf. */
  readonly memberOf?: readonly string[];
}

/**
 * The groupings of a GroupsExample. `region`: The place's region (the level above). `size`: Population size bands.
 * `urban`: Urban or rural. `indicator`: A categorical indicator (GroupsExample.ByIndicator).
 */
export type GroupsBy = 'region' | 'size' | 'urban' | 'indicator';

/**
 * A ready-made view of the Groups tab: one indicator at a period and level, split by a grouping (ask and point,
 * ADR-0048 amendment 2026-12-06: the title may be pointed, the texts never state a result).
 */
export interface GroupsExample {
  /** Stable kebab-case id. */
  readonly id: string;
  readonly title: string;
  readonly question: string;
  /** The indicator split into groups, and its period. */
  readonly indicator: ContentAxis;
  readonly level: GeoLevel;
  /** `region`, `size`, `urban`, or `indicator` (a categorical indicator, GroupsExample.ByIndicator). */
  readonly by: GroupsBy;
  readonly lookFor: string;
  /** The categorical indicator and its period when GroupsExample.By is `indicator`; null otherwise. */
  readonly byIndicator?: ContentAxis;
  /** True: the values are divided by the population (computed in the browser, ADR-0030). */
  readonly perInhabitant?: boolean;
  /** True: opens with "Compare within the same size band" on. */
  readonly within?: boolean;
  readonly caveats?: readonly string[];
}

/** The first 8 hex digits of the SHA-256 of the file's bytes. */
export type Hash = string;

/**
 * The indicators of the same dataset that bound an indicator (ADR-0041 amendment): Low and High are indicator ids,
 * Label says what the band is ("10th–90th percentile of the models").
 */
export interface IndicatorBand {
  readonly low: string;
  readonly high: string;
  readonly label: string;
}

/**
 * What an indicator is, for the web app to find it without naming a dataset (ADR-0057). Closed list.
 * `population.resident`: Usually resident population (people who live in the place), persons. `population.domicile`:
 * Population by legal domicile (includes people living abroad), persons. `area.km2`: Total area of the place, km².
 */
export type IndicatorConcept = 'population.resident' | 'population.domicile' | 'area.km2';

/**
 * The counts behind a share or a rate (ADR-0103): value = Count ÷ Of × Scale, both of the value's own period, so
 * several periods can be added up before dividing.
 */
export interface IndicatorCounts {
  /** The numerator: the candidates who passed. */
  readonly count: CountRef;
  /** The denominator: the candidates present. */
  readonly of: CountRef;
  /** 100 for a percentage, 1,000 for a rate per 1,000. */
  readonly scale: number;
  /** What Of counts, in English ("live births"), where its indicator's unit says less; null: that unit. */
  readonly unit?: string;
}

export interface IndicatorDefinition {
  readonly id: string;
  readonly name: string;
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
  /**
   * IndicatorKind: observed (null, the default) or modelled (a projection, ADR-0041): never ranked against
   * observations, left out of movers and stand-outs, labelled "Modelled (scenario)" wherever shown.
   */
  readonly kind?: IndicatorKind;
  /** The scenario of a modelled indicator ("RCP4.5"); null for observed indicators. */
  readonly scenario?: string;
  /**
   * IndicatorSensitivity (ADR-0048): identity, civic or justice data. A sensitive indicator is never ranked and is
   * left out of movers, KPIs and stand-outs; the web app shows its fixed note. Identity and civic data have no
   * IndicatorDefinition.Direction and neutral colours; justice data always has one (ADR-0098). Null for every other
   * indicator.
   */
  readonly sensitivity?: IndicatorSensitivity;
  /**
   * Makes the indicator categorical (ADR-0048): its observations hold the integer ValueCategory.Code of one of these,
   * its aggregation is none, and it has no derived levels, value views, correlation axis or rank. The web app draws a
   * value in its ValueCategory.Color when it has one, the others in a neutral qualitative palette in this order, and
   * prints the labels. Null for numbers.
   */
  readonly categories?: readonly ValueCategory[];
  /**
   * The id of the total indicator of the same dataset that this one is a part of (ADR-0048): the dataset's parts are
   * drawn as one full bar of every part with its share of the total. Null otherwise.
   */
  readonly partOf?: string;
  /**
   * Two indicators of the same dataset that bound this one, such as the spread of a model ensemble (ADR-0041
   * amendment, wave 15). Not a confidence interval. Null otherwise.
   */
  readonly band?: IndicatorBand;
  /**
   * IndicatorMoneyBasis (ADR-0046): what the lei of a money indicator are (allocated, contracted, paid, executed);
   * the web app prints the basis and its caveat with every value. Null for indicators that are not money.
   */
  readonly moneyBasis?: IndicatorMoneyBasis;
  /**
   * IndicatorConcept (ADR-0057): what the indicator is (a population, an area), so the web app finds the denominators
   * of its value views from the catalog. At most one per concept per dataset. Null for most indicators.
   */
  readonly concept?: IndicatorConcept;
  /**
   * A cited target or limit the indicator is measured against (ADR-0057); requires a IndicatorDefinition.Direction.
   * Null otherwise.
   */
  readonly reference?: CitedReference;
  readonly table?: SourceTable;
  readonly listing?: IndicatorListing;
  /**
   * The two published counts a share or rate is made of (ADR-0103), so the web app can write "3 of 11". Null
   * otherwise.
   */
  readonly counts?: IndicatorCounts;
}

/** An indicator's members kept out of the core catalog (ADR-0044, 2026-12-04 amendment). */
export interface IndicatorDetails {
  /** The indicator id within its dataset. */
  readonly id: string;
  /** What the indicator measures, in English (translated through CatalogTexts). */
  readonly description: string;
}

export type IndicatorDirection = 'higher-is-better' | 'lower-is-better';

/**
 * Whether an indicator's values were measured or come from a model (ADR-0041). Absent in the published file means
 * IndicatorKind.Observed; a modelled indicator always names its IndicatorDefinition.Scenario.
 */
export type IndicatorKind = 'observed' | 'modelled';

/** One association between two indicators across the places of a level. */
export interface IndicatorLink {
  readonly x: LinkSide;
  readonly y: LinkSide;
  /** Places with a value on both sides. */
  readonly n: number;
  /** Pearson's r over the N places. */
  readonly pearsonR: number;
  /** Spearman's ρ (rank correlation) over the same places; links are kept and sorted by it. */
  readonly spearmanRho: number;
  /** The partial ρ given each of the level's controls that has values for enough of these places. */
  readonly controls: readonly LinkControlResult[];
  /** The sign of r inside each parent place; null when the level has no usable parent level. */
  readonly within?: LinkWithin;
  /** Whether the two indicators also changed together over the same span (ADR-0088); null when no span qualified. */
  readonly change?: LinkChange;
  /**
   * The values of X that bound the middle fifth of the N places, at the link's period, so a place's own value of that
   * period can be placed (ADR-0101).
   */
  readonly middleX?: LinkMiddle;
  /** The same for Y. */
  readonly middleY?: LinkMiddle;
}

/**
 * Marks an indicator that counts things (units, hospitals, firms) whose own source publishes only the totals, not
 * which ones (ADR-0084). The web app then says so beside the count instead of offering a list; when another source
 * lists the same kind of thing, IndicatorListing.Related names that list, shown as that source's, with its own count.
 * An indicator whose dataset lists its records (DatasetInfo.Items) needs no listing.
 */
export interface IndicatorListing {
  /** Another dataset's itemised indicator of the same kind of thing; checked when the catalog is put together. */
  readonly related?: RelatedItems;
}

/**
 * What the lei of a money indicator are (ADR-0046); never added across bases. `allocated`: A programme's assigned
 * sum, often over several years; not paid. `contracted`: Contract value at signing; spent over the contract's years,
 * not payments. `paid`: Payments made in the period. `executed`: Budget execution: money actually spent or received
 * by the budget in the period.
 */
export type IndicatorMoneyBasis = 'allocated' | 'contracted' | 'paid' | 'executed';

/**
 * What kind of data a sensitive indicator holds (ADR-0048). `identity`: Ethnicity, mother tongue, religion. `civic`:
 * Election turnout, the mayor's party. `justice`: Crime, convictions, offences solved: counts of the police's and
 * courts' activity.
 */
export type IndicatorSensitivity = 'identity' | 'civic' | 'justice';

export interface InputFile {
  readonly source: string;
  readonly url: string;
  readonly sha256: string;
  readonly body?: string;
}

export interface IssueCount {
  /** IssueSeverity. */
  readonly severity: IssueSeverity;
  readonly code: string;
  /** How many issues of the step have this severity and code. */
  readonly count: number;
}

export type IssueSeverity = 'info' | 'warning' | 'error';

/**
 * The records one published value counts: an indicator's value for one place in one period equals the sum of its
 * items' weights (each 1 unless given), checked before the file is published (ADR-0083).
 */
export interface ItemEntry {
  /** The indicator's id in the dataset. */
  readonly indicator: string;
  /** The place's canonical id: the level the dataset counts at (a UAT); higher levels are sums of it. */
  readonly place: string;
  /** The period of the value. */
  readonly period: string;
  /** The records, in the source's order. */
  readonly items: readonly CountedItem[];
}

/**
 * The ids of a record's fields (CountedItem.Fields). A closed list, so the web app names each field in every
 * language; a builder that needs another adds it here and to the web app's labels (`shared/items/item-fields.ts`).
 * `kind`: What the record is, in the source's words ("Artă religioasă", "amenity=school", "Biserică"). `address`: The
 * address as the source writes it. `locality`: The locality (village, town) within the place, when the source names
 * it apart from the address. `date`: A date or a date and time, ISO 8601 ("2024-03-05", "2024-03-05T14:02:11Z").
 * `magnitude`: An earthquake's magnitude, as published. `depthKm`: A depth in kilometres, as published. `operator`:
 * The body the record belongs to or reports to (a museum's "subordonare", a network's operator). `denomination`: A
 * religious denomination, as the source writes it. `programme`: A programme or call a project belongs to. `status`:
 * The record's status in the source ("contracted", "radiată"). `amountLei`: An amount of money in lei, as published
 * (a plain number, decimal point). `category`: A classification, category or star rating, as the source writes it.
 * `capacity`: A capacity (rooms, places, beds), as published. `website`: The record's own website (not the source's
 * page about it, which is CountedItem.Url). `period`: A period of time ("1990–2017", "2014-2020"). `length`: A length
 * in kilometres or metres, as published with its unit.
 */
export type ItemField =
  | 'kind'
  | 'address'
  | 'locality'
  | 'date'
  | 'magnitude'
  | 'depthKm'
  | 'operator'
  | 'denomination'
  | 'programme'
  | 'status'
  | 'amountLei'
  | 'category'
  | 'capacity'
  | 'website'
  | 'period'
  | 'length';

/** A dataset's records behind its counts. */
export interface ItemsArtifact {
  readonly schemaVersion: SchemaVersion;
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
  readonly entries: readonly ItemEntry[];
}

/**
 * `knowledge/<CC>.json` (ADR-0100): how a country's published indicators connect, joined by the build from what it
 * already knows (ratio inputs, parts of a whole, two-source checks, links found, example questions) and from the
 * country's concepts. Names and relations only, never a value or a coefficient: a reader takes those from the place
 * files and `links.json`, so nothing here can disagree with them. A relation says that two indicators belong
 * together, never that one causes the other.
 */
export interface KnowledgeArtifact {
  readonly schemaVersion: SchemaVersion;
  /** `yyyyMMdd-<first 8 hex digits of the SHA-256 of the content>`; unchanged content keeps its version. */
  readonly version: Version;
  /** The country whose indicators are joined. */
  readonly countryCode: string;
  /** What the indicators measure, in the country's order; an indicator is in at most one. */
  readonly concepts: readonly KnowledgeConcept[];
  /**
   * The relations, one group per kind. A reader skips a group whose kind it does not know, so a kind can be added
   * without a new contract version.
   */
  readonly relations: readonly KnowledgeRelationGroup[];
  /** Questions about a place, each a chain of concepts, in the country's order. */
  readonly themes: readonly KnowledgeTheme[];
}

/** One thing that is measured, whoever measures it and in whatever form (a total, a rate, a share). */
export interface KnowledgeConcept {
  /** Stable kebab-case id ("hospital-beds"). */
  readonly id: string;
  /** Its name per language, English always. */
  readonly name: Readonly<Record<string, string>>;
  /** One sentence per language saying what it is. */
  readonly description: Readonly<Record<string, string>>;
  /**
   * The indicators that show the concept best, best first, as `dataset/indicator`: a view takes the first one that
   * has a value for its place and falls back to the other Indicators.
   */
  readonly lead: readonly string[];
  /** Every indicator of the concept, the leading ones included, as `dataset/indicator`, by id. */
  readonly indicators: readonly string[];
}

/** Two indicators that belong together, as `dataset/indicator`. */
export interface KnowledgeRelation {
  /** For a directed kind the one made or contained (the ratio, the part); otherwise the first side. */
  readonly from: string;
  /** For a directed kind what it is made from or part of; otherwise the second side. */
  readonly to: string;
  /** The level the relation was found at; absent when it holds at every level. */
  readonly level?: GeoLevel;
  /** The period of From the relation was found at; absent when it holds at every period. */
  readonly fromPeriod?: Period;
  /** The same for To. */
  readonly toPeriod?: Period;
  /** The id of what states it (a check, an example question); absent when the kind says it all. */
  readonly ref?: string;
}

/** Every relation of one kind. */
export interface KnowledgeRelationGroup {
  /** One of KnowledgeRelationKinds, or a later one. */
  readonly kind: string;
  readonly relations: readonly KnowledgeRelation[];
}

/** A question about a place, answered by a chain of concepts. */
export interface KnowledgeTheme {
  /** Stable kebab-case id ("children-and-schools"). */
  readonly id: string;
  /** A Material Symbols name. */
  readonly icon: string;
  /** Its title per language. */
  readonly title: Readonly<Record<string, string>>;
  /** The question it answers, per language. */
  readonly question: Readonly<Record<string, string>>;
  /** The chain, in reading order. */
  readonly steps: readonly KnowledgeThemeStep[];
}

/** One step of a theme. */
export interface KnowledgeThemeStep {
  /** The id of a concept of the same file. */
  readonly concept: string;
  /** The step's own question per language ("How many pupils are there?"). */
  readonly ask: Readonly<Record<string, string>>;
  /**
   * Why a place may have no figure here, per language, where the app withholds some (ADR-0102); absent: no source
   * publishes one.
   */
  readonly none?: Readonly<Record<string, string>>;
}

/** One legislature of one chamber. */
export interface Legislature {
  /** The year of the election that formed it, as the chamber names it ("2024"). */
  readonly id: Year;
  /** Which chamber: `deputies` or `senate`. */
  readonly chamber: string;
  /** The year the legislature began, as the chamber's page states it. */
  readonly start: Year;
  /** The year it ended; null for the sitting one. */
  readonly end?: Year;
  /** In the chamber's order. */
  readonly constituencies: readonly Constituency[];
}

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

/** A GeoJSON LineString (a line overlay, ADR-0045). */
export interface LineStringGeometry {
  readonly type: 'LineString';
  /** A line's positions in drawing order, at least two. */
  readonly coordinates: readonly Position[];
}

/**
 * The link tested on changes (ADR-0088): each side's change from an earlier period to the link's period, over the
 * places with all four values, so a place's fixed traits drop out.
 */
export interface LinkChange {
  /** X's earlier period. */
  readonly fromX: string;
  /** Y's earlier period (the same number of years before Y's period as FromX before X's). */
  readonly fromY: string;
  /**
   * `difference` (later − earlier) or `percent` (% change, only where every earlier value is above 0), as the
   * Correlation tab's change axes compute it.
   */
  readonly kind: string;
  /** Places with all four values. */
  readonly n: number;
  /** Spearman's ρ of the two changes, four decimals. */
  readonly spearmanRho: number;
}

/** A control: an indicator that may explain a link (population density for size, a value per inhabitant for wealth). */
export interface LinkControl {
  /** Stable kebab-case key a link's results refer to ("size", "wealth"). */
  readonly id: string;
  readonly indicator: LinkSide;
}

/** A link tested against one control. */
export interface LinkControlResult {
  /** The LinkControl.Id of the level's control. */
  readonly controlId: string;
  /** Places with values on X, Y and the control. */
  readonly n: number;
  /** Spearman's ρ of X and Y with the control's ranks partialled out. */
  readonly partialRho: number;
  /** The control's period used, the closest to the link's (ADR-0101); null when it is the level's own. */
  readonly period?: string;
}

/** The scan of one level of one country and the links it kept, strongest first (by |ρ|). */
export interface LinkLevel {
  readonly countryCode: string;
  /** A level id of the country. */
  readonly level: string;
  /** Indicators that met the rules (rate-like, observed, not categorical, enough places). */
  readonly indicatorsTested: number;
  /** Allowed pairs of those indicators with enough places in common. */
  readonly pairsTested: number;
  /** Of those, pairs at or above the strength and place thresholds (before the cap). */
  readonly pairsStrong: number;
  /** The indicators each link is also tested against (partial ρ), with their period. */
  readonly controls: readonly LinkControl[];
  /** The parent level whose places the within-group sign check uses; null when none was usable. */
  readonly groupLevel?: string;
  /** The kept links, at most the cap, strongest first. */
  readonly links: readonly IndicatorLink[];
}

/**
 * The middle fifth of a side's values: a place below Low is on the low side, above High on the high side, else near
 * the middle.
 */
export interface LinkMiddle {
  /** The 40th percentile. */
  readonly low: number;
  /** The 60th percentile. */
  readonly high: number;
}

/**
 * `links.json` (ADR-0058): the strongest associations between published indicators across the places of a level,
 * found by the build rather than picked by hand. Each link carries both coefficients, the places counted, its partial
 * rank correlation given each control (size, wealth) and whether its sign holds inside the parent places. Findings
 * about places, never about people, and never a cause: not ranked, not coloured better or worse. Pairs the owner
 * ruled out (justice × civic, justice × identity; ADR-0048) are never tested.
 */
export interface LinksArtifact {
  readonly schemaVersion: SchemaVersion;
  readonly generatedAt: string;
  /** One entry per country and level scanned, in the country's level order. */
  readonly levels: readonly LinkLevel[];
  /** The sources of every indicator named in a link (ADR-0025); null in files written before credits. */
  readonly credits?: ArtifactCredits;
}

/** An indicator at a period, as a link names it. */
export interface LinkSide {
  readonly datasetId: string;
  readonly indicatorId: string;
  readonly period: string;
}

/** Whether a link's sign holds inside the parent places (Simpson's paradox check). */
export interface LinkWithin {
  /** The level of the groups (counties for municipalities, regions for counties). */
  readonly parentLevel: string;
  /** Parent places with enough of their own places to compute r. */
  readonly groups: number;
  /** Of those, groups whose r has the sign of the overall r. */
  readonly sameSign: number;
  /** Groups whose r has the other sign (the rest are 0). */
  readonly oppositeSign: number;
}

/**
 * A live layer (ADR-0050): a feed the reader's browser fetches itself, never published, ranked or stored by Locatrix,
 * shown in God's Eye with the chip "Live · not checked by Locatrix". Listed by the country pack; the web app fetches
 * only URLs listed here. Allowed only when the feed is CORS-open, needs no key, its terms allow display without
 * storage, and its source is in the registry with its licence.
 */
export interface LiveLayerInfo {
  /** Stable id (`ro-usgs-earthquakes`, with its country's prefix as ADR-0063), used in the URL's `live=` list. */
  readonly id: string;
  /** The country whose map shows it. */
  readonly countryCode: string;
  /** English title, translated like every catalog text. */
  readonly title: string;
  /** Registry sources credited in the chip (licence and link come from there). */
  readonly sourceIds: readonly string[];
  /**
   * The feed URL; `{window}` is replaced by one of Windows, `{start}` by that window's start (UTC, to the minute,
   * `2026-12-08T07:31:00`) at each request.
   */
  readonly url: string;
  /** How it is drawn: `points` (the only kind today). */
  readonly kind: string;
  /**
   * How its answer is read (ADR-0063): the web app's feed adapter of this kind parses it (`usgs-geojson`, the USGS
   * summary GeoJSON; `emsc-fdsn-geojson`, EMSC's FDSN event service as GeoJSON). A feed kind the app does not know is
   * named in the panel and never fetched or drawn.
   */
  readonly feed: string;
  /** The source's own cadence; the app never polls faster. */
  readonly refreshSeconds: number;
  /** The time windows the feed offers, short first (`hour`, `day`, `week`); null when it has one. */
  readonly windows?: readonly string[];
  /** [west, south, east, north] the app keeps features inside; null = the country's box. */
  readonly bbox?: readonly number[];
  /**
   * Ids the layer had before (wave 20 M2: `usgs-earthquakes`), as a dataset's former ids (ADR-0063): the web app
   * rewrites a link's `live=` list that names one. Null when it was never renamed.
   */
  readonly formerIds?: readonly string[];
}

/**
 * "Parliamentary activity in figures" as the member's page states it. A counter the page does not state is null. They
 * count what was recorded, not what a member did for a place or how well.
 */
export interface MemberCounters {
  /** Agenda points at which the member spoke ("luări de cuvânt: la N puncte de sumar"). */
  readonly speeches?: number;
  /** Legislative proposals initiated. */
  readonly billsInitiated?: number;
  /** Of those, the ones promulgated as laws. */
  readonly billsPromulgated?: number;
  /** Questions and interpellations. */
  readonly questions?: number;
  /** Motions. */
  readonly motions?: number;
}

/** A GeoJSON MultiLineString (a line overlay, ADR-0045). */
export interface MultiLineStringGeometry {
  readonly type: 'MultiLineString';
  readonly coordinates: readonly (readonly Position[])[];
}

/** A GeoJSON MultiPolygon. */
export interface MultiPolygonGeometry {
  readonly type: 'MultiPolygon';
  readonly coordinates: readonly (readonly (readonly Position[])[])[];
}

/**
 * The columns of the values as rows, the order the app and its downloads use. The fifth, `flag`, is there only when
 * some value of some year carries a source status flag (ADR-0009, 2026-12-02 amendment).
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
  /**
   * True when the code marks a value of too few people or firms to be ranked (ADR-0103): a real value, shown and
   * coloured, but left out of ranks, stand-outs and verdicts; null otherwise.
   */
  readonly smallGroup?: boolean;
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

/** The values of one indicator in one period. */
export interface ObservationSeries {
  /** Index into the file's `indicators`. */
  readonly indicator: number;
  /** Index into the file's `periods`. */
  readonly period: number;
  /**
   * Which place each value is of, as the distance in the file's `places` from the place before (the first from 0).
   * Written when under half the places have a value; without it `values` lines up with all of `places`.
   */
  readonly places?: readonly number[];
  /** The values; null where a place has none (never zero). */
  readonly values: readonly (number | null)[];
  /**
   * Indexes into the file's `flags`: one number when every value of the series has that flag, else a list lined up
   * with `values`, null for none. Left out when no value has a flag.
   */
  readonly flags?: number | readonly (number | null)[];
}

/** A dataset's observations in one file. */
export interface ObservationsFile {
  readonly schemaVersion: SchemaVersion;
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
  /** The ids of the indicators with a value in this file, sorted. */
  readonly indicators: readonly string[];
  /** The ids of the places with a value in this file, sorted. */
  readonly places: readonly string[];
  /** The periods with a value in this file, sorted. */
  readonly periods: readonly Period[];
  /**
   * The source status codes in this file, sorted; left out when no value has one. Their meaning is in the catalog's
   * `flags`.
   */
  readonly flags?: readonly string[];
  /** One series per indicator and period with a value, by indicator, then period. */
  readonly series: readonly ObservationSeries[];
}

/** The observations file of a dataset published per year: no values, the list of its yearly files instead. */
export interface ObservationsManifest {
  readonly schemaVersion: SchemaVersion;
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

/** One year's values of a dataset published per year; every period starts with `year`. */
export interface ObservationsYearPart {
  readonly schemaVersion: SchemaVersion;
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
  /** The ids of the indicators with a value in this file, sorted. */
  readonly indicators: readonly string[];
  /** The ids of the places with a value in this file, sorted. */
  readonly places: readonly string[];
  /** The periods with a value in this file, sorted. */
  readonly periods: readonly Period[];
  /**
   * The source status codes in this file, sorted; left out when no value has one. Their meaning is in the catalog's
   * `flags`.
   */
  readonly flags?: readonly string[];
  /** One series per indicator and period with a value, by indicator, then period. */
  readonly series: readonly ObservationSeries[];
}

/** A published file of a step (relative to the data folder, '/') and its SHA-256 as published. */
export interface OutputFile {
  readonly path: string;
  readonly sha256: string;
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
  /** The icon of this category's features (OverlayIcon); null: the layer's own. */
  readonly icon?: string;
  /**
   * For categories a cited standard ranks from bad to good (the status of a water body, ADR-0140): -2 (worst) to 2
   * (best), 0 in the middle. The web app then draws them on the rating scale, dark red to dark green. On every
   * category or none, never beside a severity.
   */
  readonly rating?: number;
}

/**
 * A feature of an overlay: its id twice (feature and properties), its name, its declared properties and a point, line
 * (ADR-0045) or polygon.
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
  readonly geometry:
    | PointGeometry
    | LineStringGeometry
    | MultiLineStringGeometry
    | PolygonGeometry
    | MultiPolygonGeometry;
}

/** An overlay's features, with the contract's version and its credits as foreign members before them. */
export interface OverlayFeatureCollection {
  readonly type: 'FeatureCollection';
  readonly schemaVersion: SchemaVersion;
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

/** `line`: LineString or MultiLineString (rivers, ADR-0045). */
export type OverlayGeometry = 'point' | 'polygon' | 'line';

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
  /** When set, the features are shown one period at a time by this date property (ADR-0045). */
  readonly time?: OverlayTime;
  /**
   * The ids the overlay was published under before (ADR-0063: `earthquakes` before `ro-earthquakes`): links naming
   * one still open it, the web app rewriting them to Id. Null (omitted) when it has none.
   */
  readonly formerIds?: readonly string[];
  /**
   * The size in bytes of Path as published (uncompressed; a server may send it gzipped): the file the web app loads
   * whole when the overlay is switched on without tiles, listed in "Points nearby" or downloaded. A tiled overlay is
   * drawn from OverlayTiles instead (its own OverlayTiles.ByteSize). Measured when the file is written, or by the
   * catalog's publisher for an entry kept from a catalog without it; absent in older catalogs.
   */
  readonly byteSize?: number;
  /**
   * For an overlay by period (Time) whose file at Path holds one period only: that period ("2025"), every feature of
   * it. The web app draws the file while it shows that period and the tiles for any other. Absent when the file is
   * not one whole period, or not known to be (a catalog written before 2026-12-21).
   */
  readonly filePeriod?: string;
  /**
   * For an overlay with tiles: how many features the file at Path holds, which can be fewer than FeatureCount (one
   * period of the layer, or an overview of it). Absent without tiles: the file is then the whole layer.
   */
  readonly fileFeatureCount?: number;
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
 * colours. Null otherwise. Icon: what the features are pictures of, an icon by its Material Symbols name
 * (OverlayIcon). Null: the web app picks one from the layer's subject, or draws plain points.
 */
export interface OverlayStyle {
  readonly colorBy?: string;
  readonly categories?: readonly OverlayCategory[];
  readonly sizeBy?: string;
  readonly sizeDomain?: readonly [number, number];
  readonly measures?: readonly string[];
  readonly ordered?: boolean;
  readonly hue?: OverlayHue;
  readonly icon?: string;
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
  /**
   * The archive's size in bytes as published: the most a reader can fetch, since the map reads only the tiles in view
   * (HTTP Range requests). Measured as for OverlayInfo.ByteSize; absent in older catalogs.
   */
  readonly byteSize?: number;
}

/**
 * An overlay shown one period at a time (ADR-0045): Property is one of its `date` properties; Resolution is one of
 * OverlayTimeResolution values. Tiles carry the period as a property of the same id, so the filter works on tiled
 * layers.
 */
export interface OverlayTime {
  readonly property: string;
  readonly resolution: OverlayTimeResolution;
}

export type OverlayTimeResolution = 'year';

/**
 * `peers/<CC>/<level>.json` (ADR-0147): what the page of a place needs to find the places most like it and to set it
 * beside them. The traits say what "alike" means, the measures what is compared; the browser finds the nearest places
 * itself, so a reader can leave a trait out. Which indicators they are is the country's written view `similar-places`
 * (ADR-0104). A finding about places, never a verdict: no score, no rank, no place called good or bad.
 */
export interface PeersArtifact {
  readonly schemaVersion: SchemaVersion;
  readonly generatedAt: string;
  /** The country's ISO code. */
  readonly countryCode: string;
  /** A level id of the country. */
  readonly level: GeoLevel;
  /** How many of the nearest places are compared. */
  readonly count: number;
  /** The level's place ids, ordinal order; every PeerSeries.Values follows it. */
  readonly places: readonly string[];
  /** What makes two places alike, in the view's order. */
  readonly traits: readonly PeerSeries[];
  /** What a place is compared on, in the view's order; never a trait. */
  readonly measures: readonly PeerSeries[];
  /**
   * What the page warns about for some places before it compares them (many registered people live elsewhere), in the
   * view's order; neither a trait nor a measure. The view has the limit and the words. Null: the view has none.
   */
  readonly checks?: readonly PeerSeries[];
  /** The sources of all of them (ADR-0025). */
  readonly credits?: ArtifactCredits;
}

/** One indicator's values over the places of a PeersArtifact. */
export interface PeerSeries {
  /** The figure's id in the view, which has its words. */
  readonly id: string;
  /** The published dataset. */
  readonly datasetId: string;
  /** One of its indicators. */
  readonly indicatorId: string;
  /** The period used, or the last one of a mean. */
  readonly period: Period;
  /** The first period of a mean over several (PeerSeries.Period included); null: one period. */
  readonly fromPeriod?: Period;
  /** A value per place, rounded to the indicator's decimals; null: none. */
  readonly values: readonly (number | null)[];
}

/**
 * A period, starting with its four-digit year: `2024` (a year or a snapshot), `2024-Q2` (quarter), `2024-06` (month),
 * `2025-2026` (a school year).
 */
export type Period = string;

/**
 * Everything the published datasets say about one place, in one small file: `places/<CC>/<level>/<id>.json`
 * (ADR-0037). Every value is copied from a published observations file; ranks, percentiles and population bands are
 * worked out by the pipeline from those values only. Credits come first, in the shape of the other observation files
 * (ADR-0025 amendment). The list of the datasets' credits is in one shared file (contract 5, PlaceContents), which
 * ContentsPath names.
 */
export interface PlaceArtifact {
  /** The contract's version (ContractVersion.Current, ADR-0063). */
  readonly schemaVersion: SchemaVersion;
  /** The place's canonical id (ADR-0023), as in `entities.json`. */
  readonly id: string;
  /** The place's name, as in `entities.json`. */
  readonly name: string;
  /** The place's level. */
  readonly level: GeoLevel;
  /** The country's ISO code. */
  readonly countryCode: string;
  /** The place it lies in, one level up (a UAT's county); null for the country. */
  readonly parentId?: string;
  /** `yyyyMMdd-<sha8>` of the file's content without the version; unchanged content keeps it. */
  readonly version: Version;
  /** Every required attribution of the place's sources, each once, joined with " · ". */
  readonly attribution: string;
  /** The file's own licence; null: each source's and each dataset's licence applies (see ContentsPath). */
  readonly licence?: LicenceRef;
  /** Each source of the datasets below once. */
  readonly sources: readonly CreditSource[];
  /**
   * Path of the country's PlaceContents, relative to the data folder: the credits entry of each dataset below, the
   * one of the same dataset version. An entry that is not there means the files are of two builds: an error, never a
   * gap.
   */
  readonly contentsPath: string;
  /** The data disclaimer the web app shows and writes into every download. */
  readonly disclaimer: string;
  /** The places this one is ranked among. */
  readonly peers: PlacePeers;
  /** Ids of the places at the same level that share a border with this one, sorted; empty when none or no boundaries. */
  readonly neighbours: readonly string[];
  /** Every dataset with at least one value for this place, in catalog order. */
  readonly datasets: readonly PlaceDataset[];
  /** Ids of the datasets published at this level that have no value for this place, in catalog order. */
  readonly missing: readonly string[];
}

/**
 * `geo/<CC>/centres.json` (ADR-0105): one point per lowest-level place, the inhabited census-grid cell its residents
 * live closest to on average, so distances between places start where people live and not in the middle of their
 * land.
 */
export interface PlaceCentresArtifact {
  readonly schemaVersion: SchemaVersion;
  /** `yyyyMMdd-<first 8 hex digits of the SHA-256 of the content>`; unchanged content keeps its version. */
  readonly version: Version;
  /** The country whose places have a centre here. */
  readonly countryCode: string;
  /** The places' level. */
  readonly level: GeoLevel;
  /** Place id → [longitude, latitude] in degrees (EPSG:4326), 4 decimals (about 10 m; a cell is 1 km wide). */
  readonly centres: Readonly<Record<string, readonly [number, number]>>;
  /** The grid's and the polygons' sources and licences (ADR-0025). */
  readonly credits?: ArtifactCredits;
}

/** The catalog's entry of a country's places' centres (PlaceCentresArtifact, ADR-0105). */
export interface PlaceCentresFile {
  /** Path of `geo/<CC>/centres.json`. */
  readonly path: string;
  /** The level whose places have a centre: the country's lowest boundary level. */
  readonly level: GeoLevel;
  /** The sources the centres are computed from (in PublishedCatalog.Sources), named where a distance is shown. */
  readonly sourceIds: readonly string[];
}

export interface PlaceCodes {
  /** The place's canonical id. */
  readonly id: string;
  /** Its codes, in the pack's order, only the schemes it has a value in. */
  readonly codes: readonly GeoCode[];
}

/** A dataset's credits entry (CreditContent) for the places of every level. */
export interface PlaceContent {
  /** What the entry describes: `dataset`. */
  readonly type: CreditContentType;
  /** The dataset's id in the catalog. */
  readonly id: string;
  /** The dataset's version; a place's dataset entry of another version does not go with this entry. */
  readonly version: Version;
  /** The dataset's title. */
  readonly title: string;
  /** The dataset's own licence; null: each source's licence applies. */
  readonly licence?: LicenceRef;
  /** Ids of the dataset's sources. */
  readonly sources: readonly string[];
  /** The notes on computed values, in the order of the catalog's indicators; null when none. */
  readonly computed?: readonly PlaceContentNote[];
}

export interface PlaceContentNote {
  /** The indicator the note is about: it goes with a place that has a value of it. */
  readonly indicator: string;
  /** The level whose values the note is about; null: every level (a formula). */
  readonly level?: GeoLevel;
  /** The note, as in CreditContent.Computed. */
  readonly note: string;
}

/**
 * The credits entries of every dataset in a country's place files, once: `places/<CC>/contents.json` (contract 5;
 * before, each place file repeated them). A place's own list is the entries of its datasets (same id and
 * PlaceContent.Version), each with the notes of the indicators the place has at its level.
 */
export interface PlaceContents {
  /** The contract's version (ContractVersion.Current, ADR-0063). */
  readonly schemaVersion: SchemaVersion;
  /** The country's ISO code. */
  readonly countryCode: string;
  /** Every required attribution of the datasets' sources, each once, joined with " · ". */
  readonly attribution: string;
  /** The one own licence of the datasets; null: each source's and each dataset's licence applies. */
  readonly licence?: LicenceRef;
  /** Each source of the datasets once. */
  readonly sources: readonly CreditSource[];
  /** One entry per dataset with a value for any place, in catalog order. */
  readonly contents: readonly PlaceContent[];
  /** The data disclaimer the web app shows and writes into every download. */
  readonly disclaimer: string;
}

export interface PlaceDataset {
  /** The dataset's id in the catalog. */
  readonly id: string;
  /** The dataset's version the values were copied from; also names its entry in the shared contents. */
  readonly version: Version;
  /**
   * The periods this place has a value in for any of the dataset's indicators, ascending; every indicator's `values`
   * line up with it.
   */
  readonly periods: readonly Period[];
  /** The dataset's indicators with at least one value for this place, in catalog order. */
  readonly indicators: readonly PlaceIndicator[];
}

/** Where a country's place files are (ADR-0037): `<Path>/<level>/<id>.json`. */
export interface PlaceFiles {
  /** The folder, relative to the catalog (`places/RO`). */
  readonly path: string;
  /** The levels with a file for every place. */
  readonly levels: readonly GeoLevel[];
  /** Path of the shared PlaceContents. */
  readonly contents?: string;
}

export interface PlaceIndicator {
  /** The indicator's id in the catalog. */
  readonly id: string;
  /** One value per period of the dataset entry; null where the indicator has none for this place. */
  readonly values: readonly (number | null)[];
  /** The source's status flag per period, lined up with Values; left out when no value has one. */
  readonly flags?: readonly (string | null)[];
  /**
   * The value in the place's latest period with a value, with its rank. A coverage gap there is still the latest
   * value, without a rank (as the web app's place profile).
   */
  readonly latest?: PlaceLatest;
}

/**
 * The place's latest value of an indicator and where it sits among its peers in that period. Ranks follow the
 * indicator's direction (rank 1 = best; without a direction, the highest) and leave out values whose flag is a
 * coverage gap (ADR-0015, ADR-0027) or a small group (ADR-0103), as the web app's ranks do.
 */
export interface PlaceLatest {
  /** The place's latest period with a value. */
  readonly period: Period;
  /** The value in that period. */
  readonly value: number;
  /** Its source status flag; null when none. */
  readonly flag?: string;
  /**
   * Position among the peers with a value in that period, 1 = best or highest; ties share the better rank. Null when
   * the value is a coverage gap or of a small group.
   */
  readonly rank?: number;
  /** Number of peers with a value in that period (coverage gaps and small groups left out). */
  readonly of: number;
  /**
   * Share of the other peers strictly worse (or lower) than this place, 0–100, one decimal: (of − rank − tied) ÷ (of
   * − 1) × 100, so peers with the same value count as neither; null when fewer than two peers or no rank.
   */
  readonly percentile?: number;
  /** Number of other peers with the same value in that period; null when none or no rank. */
  readonly tied?: number;
  /** Rank among the peers in the same population band, as Rank; null without a band. */
  readonly bandRank?: number;
  /** Number of peers in the band with a value in that period; null without a band. */
  readonly bandOf?: number;
  /** The country's value in that period, when published. */
  readonly countryValue?: number;
  /** The country value's source status flag; null when none. */
  readonly countryFlag?: string;
  /** Mean of the peers' values in that period (coverage gaps and small groups left out): the reference of a total. */
  readonly average?: number;
}

export interface PlacePeers {
  /** Number of places at the level in the country, this one included. */
  readonly count: number;
  /**
   * The population band this place falls in, for "rank among places of a similar size"; null when the level has no
   * population indicator or the place no population.
   */
  readonly band?: PopulationBand;
}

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

/**
 * One of five bands of equal size (quintiles) of the places at a level by their latest published population, so a
 * small place is ranked among places of a similar size. The bounds are population values of the places themselves.
 */
export interface PopulationBand {
  /** The population dataset. */
  readonly datasetId: string;
  /** The population indicator. */
  readonly indicatorId: string;
  /** The period of the populations the bands are cut from. */
  readonly period: Period;
  /** The band, 1 (smallest places) to Of. */
  readonly index: number;
  /** The number of bands (5). */
  readonly of: number;
  /** The smallest population in the band. */
  readonly from: number;
  /** The largest population in the band. */
  readonly to: number;
  /** Number of places in the band. */
  readonly count: number;
}

/** [longitude, latitude] in degrees (EPSG:4326). */
export type Position = readonly [number, number];

/** Where a dataset's or overlay's values came from and when. */
export interface Provenance {
  readonly retrievedAt: string;
  readonly sourceUpdatedAt: string | null;
  readonly geographyEdition: string;
}

/**
 * Root of the published catalog (ADR-0009), and since schema version 2 the core file `catalog.json` (ADR-0044): what
 * lists, maps, search and the dashboard need, loaded by every page. Two kinds of members are in memory only (the
 * pipeline's whole catalog) and published in their own files by `Publishing/CatalogFiles`: PublishedCatalog.Texts
 * (`catalog-texts/<language>.json`, CatalogTexts) and each entry's provenance notes and source URLs
 * (`catalog-details.json`, CatalogDetails). Every file of one build carries its PublishedCatalog.GeneratedAt.
 */
export interface PublishedCatalog {
  readonly schemaVersion: SchemaVersion;
  readonly generatedAt: string;
  readonly countries: readonly CountryInfo[];
  readonly sources: readonly SourceInfo[];
  readonly datasets: readonly DatasetInfo[];
  readonly overlays?: readonly OverlayInfo[];
  /** Display names of the dataset and overlay categories (ADR-0029); absent in older catalogs. */
  readonly categories?: readonly CategoryInfo[];
  readonly scenes?: readonly SceneInfo[];
  readonly live?: readonly LiveLayerInfo[];
  /**
   * How a count is written with its unit in English (ADR-0029, an optional member per ADR-0070): unit as an indicator
   * or overlay property writes it ("units") → CLDR plural category → the unit's form for that category
   * (`{"one":"unit"}`: "1 unit"). A category without a form, and a unit without an entry, are written with the unit's
   * own text. Only units that count things (`Localisation/unit-forms.json`); absent when none, and in older catalogs.
   */
  readonly unitForms?: Readonly<Record<string, Readonly<Record<string, string>>>>;
}

/**
 * The modes of a dashboard ranking (`ContentRanking.Mode`, ADR-0063). `value`: The highest values of the latest
 * period.
 */
export type RankingMode = 'value' | 'growth' | 'decline';

/** An indicator of another dataset whose records list the same kind of thing (ADR-0084). */
export interface RelatedItems {
  /** The dataset id; its catalog entry must list Indicator in its items. */
  readonly dataset: string;
  /** The indicator id in that dataset. */
  readonly indicator: string;
}

/** One indicator at its latest period with at least 30 places. */
export interface RelationIndicator {
  readonly datasetId: string;
  readonly indicatorId: string;
  readonly period: Period;
  /** Places with a value at RelationIndicator.Period. */
  readonly n: number;
  /** The dataset's catalog category. */
  readonly category: string;
  /**
   * The indicator's sensitivity (civic, identity, justice); null when none. Pairs the country forbids (justice ×
   * civic or identity) are never set side by side.
   */
  readonly sensitivity?: string;
  /**
   * The country's same-measure families the indicator belongs to (pairs within one are true by definition); null when
   * none.
   */
  readonly families?: readonly string[];
  /**
   * The published indicators this one is computed from (`datasetId/indicatorId`), population and area left out: two
   * indicators sharing an input are partly one number; null when none.
   */
  readonly inputs?: readonly string[];
  /** True when the value divides by the population (so two such indicators share a denominator, ADR-0091). */
  readonly perInhabitant: boolean;
  /** One value per place in RelationsArtifact.Places order; null where none is published. */
  readonly values: readonly (number | null)[];
  /**
   * An earlier period of the dataset, about five years before RelationIndicator.Period (3–10) with at least 30
   * places, for the "held earlier?" check; null when none.
   */
  readonly earlierPeriod?: string;
  /** The values at RelationIndicator.EarlierPeriod, in place order; null with it. */
  readonly earlierValues?: readonly (number | null)[];
}

/**
 * `relations/<CC>/<level>.json` (ADR-0090): the latest values of every indicator the links step tests (ADR-0058), one
 * row per indicator over one list of places, so the browser can set any indicator against every other one ("What goes
 * with…", "Explain…") and weigh the evidence of a pattern (ADR-0091) without loading every dataset. Values are
 * published values, rounded to the indicator's decimals; nothing here is a finding. Places, never people.
 */
export interface RelationsArtifact {
  readonly schemaVersion: SchemaVersion;
  readonly generatedAt: string;
  /** The country's ISO code. */
  readonly countryCode: string;
  /** A level id of the country with at least 30 places. */
  readonly level: GeoLevel;
  /** Every place of the level, by id: the order of every value list. */
  readonly places: readonly string[];
  /**
   * The parent id of each place, in RelationsArtifact.Places order (within-parent checks); left out at a level whose
   * places have no parent with at least 8 places below the country (the links' within-parent rule).
   */
  readonly parents?: readonly string[];
  /**
   * The controls a pattern is tested against (size, wealth, age: the country's link controls), each also one of
   * RelationsArtifact.Indicators at the period given.
   */
  readonly controls: readonly LinkControl[];
  /**
   * The population each place's per-inhabitant values divide by, in RelationsArtifact.Places order
   * (RelationsArtifact.PopulationIndicator at its period); null where unknown.
   */
  readonly population: readonly (number | null)[];
  /** The indicator RelationsArtifact.Population comes from. */
  readonly populationIndicator: LinkSide;
  /**
   * Population by domicile ÷ census residents of each place (both at the census year), in RelationsArtifact.Places
   * order: far above 1, per-inhabitant values divide by people who live elsewhere; null where either is missing; left
   * out for the whole level when the country has no census residents.
   */
  readonly registerRatio?: readonly (number | null)[];
  /** Every indicator tested, with its values. */
  readonly indicators: readonly RelationIndicator[];
  /** The sources of every indicator listed (ADR-0025). */
  readonly credits?: ArtifactCredits;
}

/**
 * `relations/<CC>/<level>.context.json` (ADR-0090, ADR-0091): the part of a level's relations file
 * (RelationsArtifact) the evidence of one chosen pair needs, so the correlation tab does not load every indicator's
 * values: the places with their parents, population and register ratio, the controls with their values, and what is
 * known of every tested indicator except its values. The values at an indicator's earlier period are in a file of
 * their own (RelationsEarlierArtifact), read for the two sides of the pair only. Same step and same numbers as the
 * relations file; nothing here is computed anew.
 */
export interface RelationsContextArtifact {
  readonly schemaVersion: SchemaVersion;
  readonly generatedAt: string;
  /** The country's ISO code. */
  readonly countryCode: string;
  /** A level id of the country with at least 30 places. */
  readonly level: GeoLevel;
  /** Every place of the level, by id: the order of every value list, also of the earlier files. */
  readonly places: readonly string[];
  /** The parent id of each place; left out where the relations file has none. */
  readonly parents?: readonly string[];
  /** The controls a pattern is tested against (size, wealth, age), with their values. */
  readonly controls: readonly RelationsContextControl[];
  /** The population each place's per-inhabitant values divide by; null where unknown. */
  readonly population: readonly (number | null)[];
  /** The indicator RelationsContextArtifact.Population comes from. */
  readonly populationIndicator: LinkSide;
  /**
   * Population by domicile ÷ census residents of each place; null where either is missing; left out for the whole
   * level when the country has no census residents.
   */
  readonly registerRatio?: readonly (number | null)[];
  /** Every indicator of the relations file, without its values. */
  readonly indicators: readonly RelationsContextIndicator[];
  /** The sources of the values in this file: the controls, the population and the register ratio (ADR-0025). */
  readonly credits?: ArtifactCredits;
}

/** A control with its values. */
export interface RelationsContextControl {
  /** The control's id (size, wealth, age). */
  readonly id: string;
  /** Its indicator and period, also one of RelationsContextArtifact.Indicators. */
  readonly indicator: LinkSide;
  /** One value per place in RelationsContextArtifact.Places order; null where none is published. */
  readonly values: readonly (number | null)[];
}

/** What the evidence needs to know of an indicator besides its values (see RelationIndicator). */
export interface RelationsContextIndicator {
  readonly datasetId: string;
  readonly indicatorId: string;
  /** The period of its values in the relations file: the earlier check is made for this one only. */
  readonly period: Period;
  /** The country's same-measure families it belongs to; null when none. */
  readonly families?: readonly string[];
  /** The published indicators it is computed from (`datasetId/indicatorId`); null when none. */
  readonly inputs?: readonly string[];
  /** True when the value divides by the population. */
  readonly perInhabitant: boolean;
  /** The file of its values at an earlier period; null when it has no earlier period. */
  readonly earlier?: RelationsEarlierFile;
}

/**
 * `relations/<CC>/<level>/<datasetId>.<indicatorId>.json` (ADR-0091): one indicator's values at its earlier period,
 * for the "held earlier?" check. Named by the level's RelationsContextArtifact.
 */
export interface RelationsEarlierArtifact {
  readonly schemaVersion: SchemaVersion;
  readonly generatedAt: string;
  /**
   * The first 8 hex characters of the SHA-256 of this file's content (without `generatedAt` and with an empty hash)
   * and the context file's `places`, whose order the values are in.
   */
  readonly hash: string;
  /** The country's ISO code. */
  readonly countryCode: string;
  /** The level of the places. */
  readonly level: GeoLevel;
  readonly datasetId: string;
  readonly indicatorId: string;
  /** The earlier period the values are of. */
  readonly period: Period;
  /**
   * One value per place, in the order of the context file's `places` (every place of the level, by id); null where
   * none is published.
   */
  readonly values: readonly (number | null)[];
  /** The dataset's sources (ADR-0025). */
  readonly credits?: ArtifactCredits;
}

/** Where an indicator's values at its earlier period are. */
export interface RelationsEarlierFile {
  /** The earlier period (RelationIndicator.EarlierPeriod). */
  readonly period: Period;
  /** The file, relative to the data folder. */
  readonly path: string;
  /**
   * The file's own RelationsEarlierArtifact.Hash: a reader appends it to the path so a changed file is fetched anew,
   * and refuses a file that says another one.
   */
  readonly hash: string;
}

/**
 * A ready-made view of the Relations tab (ADR-0145): one indicator against every other (RelationsModes.With), or a
 * main one against several at once (RelationsModes.Explain). Opening it sets `rmode`, `rlevel`, and `rind` with
 * `rcat`, or `ry` with `rx`. Always the latest periods. Ask and point: the texts never state a result or a number.
 */
export interface RelationsExample {
  /** Stable kebab-case id (keys and test names, never shown). */
  readonly id: string;
  /** Short title of the card; may be pointed, never states a result. */
  readonly title: string;
  /** The question the view answers, one sentence. */
  readonly question: string;
  /** One of RelationsModes. */
  readonly mode: RelationsMode;
  /** The level whose places are compared. */
  readonly level: GeoLevel;
  /** The indicator picked, or the main one. */
  readonly indicator: ContentIndicator;
  /** What to look for in the table. */
  readonly lookFor: string;
  /** The indicators set against the main one, in order, one to six; exactly with RelationsModes.Explain. */
  readonly others?: readonly ContentIndicator[];
  /** The catalog categories the list keeps; only with RelationsModes.With; null: all. */
  readonly categories?: readonly string[];
  /** What it is about (one of CorrelationThemes); null: "Other". */
  readonly theme?: CorrelationTheme;
  /** Caveats of this example (the tab adds the general ones); null: none. */
  readonly caveats?: readonly string[];
}

/**
 * The modes of a RelationsExample (the web app's `rmode`). `with`: One indicator against every other one. `explain`:
 * A main indicator against several at once.
 */
export type RelationsMode = 'with' | 'explain';

/**
 * `representation/<CC>.json` (ADR-0048): the members of a country's chamber of deputies per legislature and
 * constituency, as the chamber's own site publishes them, with the official counters. Names are the members' official
 * names, nothing else about a person: no birth date or age, address, photo, CV, declaration or sanction, and no
 * score, rank or "most active". A record of who represents a place, not a measure of anyone.
 */
export interface RepresentationArtifact {
  readonly schemaVersion: SchemaVersion;
  /** `yyyyMMdd-<first 8 hex digits of the SHA-256 of the content>`; unchanged content keeps its version. */
  readonly version: Version;
  /** The country the file belongs to. */
  readonly countryCode: string;
  /** The date the chamber's pages were read, `yyyy-MM-dd`; unchanged content keeps the date of its first reading. */
  readonly readOn: CalendarDate;
  /** Newest first. */
  readonly legislatures: readonly Legislature[];
  /** The chamber's credit (ADR-0025): source, licence note and the disclaimer. */
  readonly credits?: ArtifactCredits;
}

/** One member of the chamber. */
export interface RepresentationMember {
  /** The official name as the chamber lists it. */
  readonly name: string;
  /** The party the member was elected for, as the chamber writes it. */
  readonly partyAtElection: string;
  /** The party now (or at the end of the mandate) when it differs from the election's; null when unchanged. */
  readonly partyNow?: string;
  /** The parliamentary group now (or at the end of the mandate); null where the chamber's member page was not read. */
  readonly group?: string;
  /** The member's official page on the chamber's site. */
  readonly url: string;
  /** The chamber's official counters; null where the member page was not read. */
  readonly counters?: MemberCounters;
}

export interface SceneIndicator {
  readonly datasetId: string;
  readonly indicatorId: string;
  /** The period shown; null = the indicator's default period. */
  readonly period?: string;
}

/**
 * A God's Eye scene (ADR-0043): a stored view of published layers with a question that asks and points, never a
 * result. Declared in the country pack's `scenes.json`; the pipeline publishes only scenes whose every id and period
 * is in the catalog. Texts are catalog texts (translated through PublishedCatalog.Texts).
 */
export interface SceneInfo {
  readonly id: string;
  readonly countryCode: string;
  readonly title: string;
  readonly question: string;
  readonly lookFor: string;
  /** What the reader should keep in mind (periods of each layer, scope of a source). */
  readonly caveats: readonly string[];
  readonly view: SceneView;
  /** The same question as a scatter in Analytics → Correlation; null when it has none. */
  readonly scatter?: SceneScatter;
}

/** An overlay of a scene coloured by one of its declared measures (OverlayStyle.Measures). */
export interface SceneMeasure {
  /** An overlay the scene shows (in SceneView.Overlays). */
  readonly overlayId: string;
  /** The measure: one of the overlay's declared measure properties. */
  readonly property: string;
}

/** The scene's question as a correlation (x, y, level), each indicator with its period. */
export interface SceneScatter {
  readonly x: SceneIndicator;
  readonly y: SceneIndicator;
  readonly level: string;
}

/** What a scene shows: the map's level, fill, optional compare indicator, overlays, value view and camera. */
export interface SceneView {
  /** The level the fill is drawn at (a level id of the country). */
  readonly level: string;
  readonly fill: SceneIndicator;
  readonly compare?: SceneIndicator;
  readonly overlays?: readonly string[];
  /** The value view (`published`, `change`, `diff`, `capita`, `km2`); null = as published. */
  readonly values?: string;
  /** The earlier period of a change or difference view; null otherwise. */
  readonly from?: string;
  /** A place id to select and frame; null to frame Bbox or the country. */
  readonly place?: string;
  /** [west, south, east, north] in degrees to frame; null to frame the place or the country. */
  readonly bbox?: readonly number[];
  /** How overlays of Overlays are coloured: at most one measure per overlay; null = their default colours. */
  readonly measures?: readonly SceneMeasure[];
}

/**
 * The artifact contract's version (ADR-0063), the same in every published file: 5. Readers refuse a version they do
 * not know.
 */
export type SchemaVersion = 5;

/**
 * `search/<CC>/features.json` (ADR-0075): the named features of a country's point overlays, so the app can find a
 * station, a dam or a monument by name without loading its layer. Only what the overlays already publish: each
 * feature's id, name and position as its layer gives them. A layer whose names may be private persons' names is left
 * out (the country pack says which), so is a layer without distinctive names.
 */
export interface SearchIndexArtifact {
  readonly schemaVersion: SchemaVersion;
  /** `yyyyMMdd-<first 8 hex digits of the SHA-256 of the content>`; unchanged content keeps its version. */
  readonly version: Version;
  /** The country whose overlays are indexed. */
  readonly countryCode: string;
  /** Each indexed overlay with its named features, by overlay id. */
  readonly layers: readonly SearchIndexLayer[];
  /** The overlays' sources and licences (ADR-0025): an entry of the index stays under its layer's licence. */
  readonly credits?: ArtifactCredits;
}

/** A named point of an overlay. */
export interface SearchIndexFeature {
  /** The feature's id as the overlay publishes it (`feature=` of a God's Eye link). */
  readonly id: string;
  /** Its name as the overlay publishes it. */
  readonly name: string;
  /** [longitude, latitude] in degrees, 5 decimals (about a metre). */
  readonly position: readonly [number, number];
  /** The id of the lowest-level place holding it, when its layer gives one; absent otherwise. */
  readonly place?: string;
}

/** One overlay's named features in the search index. */
export interface SearchIndexLayer {
  /** The overlay's id in the catalog (`overlays=` of a God's Eye link). */
  readonly overlayId: string;
  /** The version of the overlay file the features were read from. */
  readonly overlayVersion: Version;
  /** Its features with a name, in the order the overlay publishes them. */
  readonly features: readonly SearchIndexFeature[];
}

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
  /**
   * The publisher's square icon (its site's favicon or touch icon) as the pipeline fetched it, a path from the data
   * root (`logos/<sha>.<ext>`, ADR-0085); absent when none was found. Shown only to identify the publisher.
   */
  readonly icon?: string;
  /**
   * The publisher's logo as its own site or portal page shows it (a header image, its structured-data or `og:logo`
   * image, a portal's uploaded organisation image), a path like SourceInfo.Icon; absent when none was found.
   */
  readonly logo?: string;
  /**
   * True when much of the SourceInfo.Logo's outline is light on transparency (made for a dark header, ADR-0085): the
   * app draws it on a dark plate on light pages. Absent otherwise.
   */
  readonly logoLight?: boolean;
}

/**
 * The source's own table a value comes from (ADR-0084): a TEMPO matrix, a Eurostat dataset, a data.gov.ro resource,
 * so the web app can link a value to the exact table it was read from, not only to the publisher's home page.
 */
export interface SourceTable {
  /** The source's code or name for the table ("TUR101C", "demo_r_pjanaggr3"). */
  readonly code: string;
  /** A page where people can open that table; null when the source has no link to one table. */
  readonly url?: string;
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

/** One stand-out. */
export interface Standout {
  /** Index into StandoutsArtifact.Indicators. */
  readonly indicator: number;
  /** The place's percentile rank on the indicator (0 lowest, 100 highest), one decimal. */
  readonly rank: number;
  /** The fitted rank for its controls, one decimal (may fall outside 0–100). */
  readonly expectedRank: number;
  /** The standardised residual: (rank − expected) / residual SD, two decimals; positive is above. */
  readonly z: number;
}

/**
 * The sides of a StandoutsExample (the web app's `sodir`). `above`: Above what size and wealth suggest. `below`:
 * Below it.
 */
export type StandoutDirection = 'above' | 'below';

/** One indicator fitted on the controls. */
export interface StandoutIndicator {
  readonly datasetId: string;
  readonly indicatorId: string;
  readonly period: Period;
  /** Places with the indicator and every control. */
  readonly n: number;
  /** Share of the variance of the indicator's ranks the controls' ranks account for, three decimals. */
  readonly rSquared: number;
  /** Standard deviation of the residuals in rank points (n − k − 1 degrees of freedom), two decimals. */
  readonly residualSd: number;
}

/** A place and the indicators it stands out on, largest |z| first (ties by indicator index), at most ten. */
export interface StandoutPlace {
  readonly id: string;
  readonly standouts: readonly Standout[];
}

/**
 * `standouts/<CC>/<level>.json` (ADR-0087): for every place of a level, the indicators on which it sits far from what
 * places of its size and wealth usually show. Per indicator, every value and every control becomes a percentile rank
 * among the places with all of them; the indicator's rank is fitted on the controls' ranks by least squares; a
 * place's standardised residual is its distance from that fit in residual standard deviations. Places, never people;
 * never a cause or a verdict; sensitive indicators are never tested.
 */
export interface StandoutsArtifact {
  readonly schemaVersion: SchemaVersion;
  readonly generatedAt: string;
  /** The country's ISO code. */
  readonly countryCode: string;
  /** A level id of the country. */
  readonly level: GeoLevel;
  /** The indicators every fit uses (the country's link controls, ADR-0058), with their period. */
  readonly controls: readonly LinkControl[];
  /** A place lists an indicator only when the absolute standardised residual is at least this. */
  readonly minAbsZ: number;
  /** Every indicator tested, in the order Standout.Indicator refers to. */
  readonly indicators: readonly StandoutIndicator[];
  /** Places with at least one stand-out, by id. */
  readonly places: readonly StandoutPlace[];
  /** The sources of the controls and of every indicator listed (ADR-0025). */
  readonly credits?: ArtifactCredits;
}

/**
 * A ready-made view of the Stand-outs tab (ADR-0145): which places sit far from what their size and wealth suggest on
 * one ranked indicator. Opening it sets `soind`, `solevel` and `sodir`. No period (the tab's size and wealth are
 * always the latest) and no place (none is singled out). Ask and point: the texts never state a result, a number or a
 * place.
 */
export interface StandoutsExample {
  /** Stable kebab-case id (keys and test names, never shown). */
  readonly id: string;
  /** Short title of the card; may be pointed, never states a result. */
  readonly title: string;
  /** The question the view answers, one sentence. */
  readonly question: string;
  /** The indicator (ranked: never sensitive or categorical, ADR-0048). */
  readonly indicator: ContentIndicator;
  /** The level whose places are fitted. */
  readonly level: GeoLevel;
  /** What to look for in the lists and on the map. */
  readonly lookFor: string;
  /** What it is about (one of CorrelationThemes); null: "Other". */
  readonly theme?: CorrelationTheme;
  /** Which side it opens on (one of StandoutDirections); null: both. */
  readonly direction?: StandoutDirection;
  /** Caveats of this example (the tab adds the general ones); null: none. */
  readonly caveats?: readonly string[];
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

/** One step's source files, for the fingerprint its report entry records. */
export interface StepInputFiles {
  /** The step's id in the build report. */
  readonly id: string;
  /**
   * The report entry's StepInputs.Hash these files belong to: an entry whose hash differs from the report's is not
   * used (the step then runs once, as when it has no entry).
   */
  readonly hash: string;
  /** The source files the step read: source, URL, request body and SHA-256 as cached. */
  readonly files: readonly InputFile[];
  /**
   * The files the step published with their SHA-256 (StepInputs.Outputs, ADR-0038 2026-12-14 amendment); absent in
   * sidecars written before it.
   */
  readonly outputs?: readonly OutputFile[];
}

export interface StepInputs {
  /**
   * SHA-256 of everything below: the code, the geography, every source file the step read and, since ADR-0038, its
   * spec file, the versions of the datasets it read and its other inputs. Equal hashes mean the step would write the
   * same files.
   */
  readonly hash: string;
  /** When the published files were made from these inputs (kept while they are unchanged). */
  readonly builtAt: string;
  /**
   * The source files (as cached), so the next build can check them without downloading. Since the ADR-0038 amendment
   * of 2026-12-04 they are written to `build-inputs.json` (BuildInputs), not to the report: absent in the report,
   * filled in again when the pipeline reads it. Reports written before the amendment carry them here.
   */
  readonly files?: readonly InputFile[];
  /** SHA-256 of the step's code group: its source files as compiled, and the .NET runtime (ADR-0038). */
  readonly code?: string;
  /** SHA-256 of the geography reference the step matched against (edition, source, every entity). */
  readonly geography?: string;
  /** SHA-256 of the step's dataset spec file (ADR-0031), for datasets defined by one. */
  readonly spec?: string;
  /** The published datasets the step read, id → version (derived datasets, place files). */
  readonly datasets?: Readonly<Record<string, string>>;
  /**
   * Anything else the files depend on, name → value (an overlay's country frame and build year, a level's
   * boundaries).
   */
  readonly other?: Readonly<Record<string, string>>;
  /**
   * The files the step published (its observations file, yearly files and records, an overlay's files, every place
   * file), each with its SHA-256 as published (ADR-0038, 2026-12-14 amendment): a kept step's check re-hashes them
   * and the step runs when one is missing or differs. Not part of StepInputs.Hash. Like StepInputs.Files, written to
   * `build-inputs.json` and absent in the report; absent for steps recorded before the amendment.
   */
  readonly outputs?: readonly OutputFile[];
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
 * `timetables/<CC>.json` (ADR-0051): a country's scheduled passenger trains as the operators' published timetables
 * give them: the stations with the position the `ro-rail-stations` overlay uses, and per train its operator, number,
 * category, calendar and ordered passenger stops with their times. What the timetable plans, never where a train is:
 * no delay, no live position. No personal data exists in it.
 */
export interface TimetableArtifact {
  readonly schemaVersion: SchemaVersion;
  /** `yyyyMMdd-<first 8 hex digits of the SHA-256 of the content>`; unchanged content keeps its version. */
  readonly version: Version;
  /** The country the file belongs to. */
  readonly countryCode: string;
  /** The timetable year as the publisher names it ("2026-2027"). */
  readonly period: string;
  /** The first day the timetable is valid, `yyyy-MM-dd`. */
  readonly validFrom: CalendarDate;
  /** The last day it is valid, `yyyy-MM-dd`. */
  readonly validTo: CalendarDate;
  /** The IANA time zone the times are in ("Europe/Bucharest"). */
  readonly timeZone: string;
  /** Each operator whose timetable was read, with the package and licence it is published under. */
  readonly operators: readonly TimetableOperator[];
  /** Every station a published train stops at, by code. */
  readonly stations: readonly TimetableStation[];
  /** The trains, by operator and number. */
  readonly trains: readonly TimetableTrain[];
  /** The sources' credits (ADR-0025): the timetables under each licence and the station positions. */
  readonly credits?: ArtifactCredits;
}

/** A calendar entry as the timetable gives it. */
export interface TimetableCalendar {
  /** First date it covers, `yyyy-MM-dd`. */
  readonly from: CalendarDate;
  /** Last date it covers, `yyyy-MM-dd`. */
  readonly to: CalendarDate;
  /**
   * The timetable's day pattern: bit 0 Monday … bit 6 Sunday (read from the timetables' own single-date entries); the
   * higher bits are not documented and not read.
   */
  readonly days: number;
}

/**
 * The track between two consecutive passenger stops, stored once for both directions, from the station whose code
 * sorts first.
 */
export interface TimetableLeg {
  /** The code of the station it starts at; before To in ordinal order. */
  readonly from: string;
  /** The code of the station it ends at. */
  readonly to: string;
  /** The metres of railway between them as the timetable gives them. */
  readonly metres: number;
  /**
   * The track as [longitude, latitude] points with 5 decimals, from the place on the track nearest the first station
   * to the one nearest the second. Legs on the same track share its points.
   */
  readonly line: readonly Position[];
  /**
   * The trains that take this way, as `operator|number`, when it is not the usual one between the two stations;
   * absent on the usual one, which every other train takes.
   */
  readonly trains?: readonly string[];
  /**
   * The timing points on the way with their place on the line, in order; absent when there are none (an additive
   * optional member, ADR-0070).
   */
  readonly via?: readonly (readonly [string, number])[];
}

/** A railway operator whose timetable is in the file. */
export interface TimetableOperator {
  /** The operator as the publisher names its package ("Softrans S.R.L."). */
  readonly name: string;
  /** The source registry id of its package's licence (in TimetableArtifact.Credits). */
  readonly sourceId: string;
  /** The timetable file read. */
  readonly url: string;
  /** How many of its trains the file holds. */
  readonly trains: number;
}

/** A station or halt. */
export interface TimetableStation {
  /** The timetable's station code. */
  readonly code: string;
  /** Its name as the timetables write it, with comma-below letters. */
  readonly name: string;
  /** The municipality (UAT) it lies in, found by Locatrix; null without a position or abroad. */
  readonly placeId?: string;
  /** Its position (WGS 84) from the station positions source; null when that source has none. */
  readonly longitude?: number;
  /** See Longitude. */
  readonly latitude?: number;
  /**
   * True when the position may be wrong: the station lies 500 m or more from it by the timetable's metres on both
   * sides and the railway in OpenStreetMap (the build report's `timetables.position-off`, with the distances;
   * ADR-0110), or it ends a stretch whose two positions are farther apart in a straight line than along the railway
   * (`rail.position-suspect`). The position is still the source's; the trains' tracks (TimetableTracks) stop at the
   * right place.
   */
  readonly positionSuspect?: boolean;
}

/** A passenger stop of a train. */
export interface TimetableStop {
  /** The station's code (TimetableStation.Code). */
  readonly station: string;
  /** Seconds after midnight of the train's first day when it arrives; null at its first stop. */
  readonly arrival?: number;
  /** The same for its departure; null at its last stop. */
  readonly departure?: number;
}

/** One level's places that hold a stop, sorted by id. */
export interface TimetableStopLevel {
  /** The level id ("lau", "county"). */
  readonly level: string;
  readonly places: readonly TimetableStopPlace[];
}

/** A place with at least one stop. */
export interface TimetableStopPlace {
  /** The place's id. */
  readonly id: string;
  /** How many stations of the rail timetable lie in it (0 when none). */
  readonly rail: number;
  /** How many stops of the city transit feeds lie in it (0 when none); a stop two feeds share counts twice. */
  readonly transit: number;
}

/**
 * `timetable-stops/<CC>.json`: which places hold a stop of the published timetables, so the web app offers "Show
 * departures" only where a stop exists. Read from the published files, never from a source: the rail stations of
 * `timetables/<CC>.json` (ADR-0051) by the place the timetable gives them, the stops of every city transit feed of
 * `transit/<CC>/` (ADR-0074) by the lowest-level place their position lies in. A place at a higher level holds a stop
 * when any place below it does. Places without a stop are not listed; stops in no place (abroad, at sea) are counted
 * in the build report, never spread.
 */
export interface TimetableStopsArtifact {
  readonly schemaVersion: SchemaVersion;
  /** `yyyyMMdd-<first 8 hex digits of the SHA-256 of the content>`; unchanged content keeps its version. */
  readonly version: Version;
  /** The country the file belongs to. */
  readonly countryCode: string;
  /** The version of the rail timetable read; absent when none is published. */
  readonly timetable?: string;
  /** The version of the city transit index read; absent when none is published. */
  readonly transit?: string;
  /** Every level of the country, from the lowest, with its places that hold a stop. */
  readonly levels: readonly TimetableStopLevel[];
  /** The credits (ADR-0025) of the files read: the timetable's and the transit index's sources. */
  readonly credits: ArtifactCredits;
}

/**
 * `timetables/<CC>.tracks.json` (ADR-0110): the railway track between every two consecutive stops of the trains of
 * `timetables/<CC>.json`, so a scheduled train can be drawn along it. The lines come from OpenStreetMap, so the file
 * is under the ODbL, apart from the timetable's (ADR-0018). Which way a train goes is the timetable's own: the timing
 * points it passes and the metres of railway between them. A leg whose track could not be found, or whose length does
 * not agree with the timetable, is absent (the build report lists it), never drawn as a guess.
 */
export interface TimetableTracks {
  readonly schemaVersion: SchemaVersion;
  /** `yyyyMMdd-<first 8 hex digits of the SHA-256 of the content>`; unchanged content keeps its version. */
  readonly version: Version;
  /** The country the file belongs to. */
  readonly countryCode: string;
  /** The version of the `timetables/<CC>.json` the legs were made for. */
  readonly timetable: Version;
  /** The legs, by their two stations; of several ways between the same two, the usual one first. */
  readonly legs: readonly TimetableLeg[];
  /** The credits (ADR-0025) with the file's own licence, the ODbL. */
  readonly credits: ArtifactCredits;
}

/** One train of the timetable. */
export interface TimetableTrain {
  /** The operator's name (TimetableOperator.Name). */
  readonly operator: string;
  /** The train's number ("1644"). */
  readonly number: string;
  /** Its category as the timetable writes it ("IR-N", "R"). */
  readonly category: string;
  /** The days it runs: it runs on a date that any entry covers. */
  readonly calendars: readonly TimetableCalendar[];
  /**
   * Its passenger stops in order (a station it calls at twice appears twice). Times count seconds from midnight of
   * the day the train starts; a train past midnight keeps counting (01:00 the next day is 90,000).
   */
  readonly stops: readonly TimetableStop[];
  /**
   * The timing points it goes through where nobody boards or alights, in order, with their planned times; absent when
   * it has none or their times cannot be read in order (an additive optional member, ADR-0070).
   */
  readonly passes?: readonly (readonly [number, string, number, number?])[];
}

/**
 * `transit/<CC>/<feed>.json` (ADR-0074): one city's scheduled trips from its static GTFS feed, compact: stops and
 * routes listed once, and since contract version 5 also what trips repeat: their route, headsign and stops (Patterns)
 * and the time from each stop to the next (Profiles). Trip `[p, f, s, t]` runs pattern `p` on the dates of service
 * `s`: it is at the pattern's first stop at `t` and at each next one the next number of profile `f` later. Times are
 * seconds from midnight of the service date (past 86,400 after midnight): the departure, the arrival at the last
 * stop. No personal data exists in it.
 */
export interface TransitFeedArtifact {
  readonly schemaVersion: SchemaVersion;
  /** See TransitIndexArtifact.Version. */
  readonly version: Version;
  /** The feed's source registry id. */
  readonly id: string;
  /** The city and operator as shown. */
  readonly name: string;
  /** The source registry id of the feed's licence. */
  readonly sourceId: string;
  /** The IANA time zone of the times. */
  readonly timeZone: string;
  /** The first day of the calendar, `yyyy-MM-dd`. */
  readonly validFrom: CalendarDate;
  /** The last day of the calendar, `yyyy-MM-dd`. */
  readonly validTo: CalendarDate;
  /** The routes trips refer to by index. */
  readonly routes: readonly TransitRoute[];
  /** The stops with a position, referred to by index; stops without one are left out (reported). */
  readonly stops: readonly TransitStop[];
  /** The service calendars trips refer to by index. */
  readonly services: readonly TransitService[];
  /** What trips share: a route, a headsign and the stops in order. */
  readonly patterns: readonly TransitPattern[];
  /**
   * The seconds from each stop to the next (never negative): one number fewer than the stops of the patterns it is
   * used with.
   */
  readonly profiles: readonly (readonly number[])[];
  /**
   * The trips, `[pattern, profile, service, start]`: indexes into Patterns, Profiles and Services, and the time at
   * the first stop.
   */
  readonly trips: readonly (readonly [number, number, number, number])[];
  /**
   * The feed's own lines its patterns run along (ADR-0111), each once: whole hundred-thousandths of a degree, the
   * first point's longitude and latitude, then for every next point its difference from the one before. Absent when
   * the feed gives none that fits.
   */
  readonly shapes?: readonly (readonly number[])[];
  /** The feed's credits (ADR-0025). */
  readonly credits?: ArtifactCredits;
  /**
   * Which of a trip's times the feed does not give exactly (ADR-0116), each case once: one letter per stop, `g` given
   * by the feed, `a` given but marked approximate by the feed (`timepoint=0`), `i` not given, interpolated by us
   * between the times around it. Absent when every time is given; a file whose stops have no id is older and does not
   * say.
   */
  readonly timeKinds?: readonly string[];
  /**
   * With TimeKinds, one index into it per profile: trips with the same times but other kinds have profiles of their
   * own.
   */
  readonly profileTimeKinds?: readonly number[];
  /**
   * Lines with trips the file does not have although the feed plans them (ADR-0116), so that a stop's board can say
   * so; absent when there are none.
   */
  readonly leftOut?: readonly TransitLeftOut[];
}

/** One city transit feed in the index. */
export interface TransitFeedEntry {
  /** The feed's source registry id ("gtfs-ro-timisoara"). */
  readonly id: string;
  /** The city and operator as shown ("Timișoara · STPT"). */
  readonly name: string;
  /** The source registry id of the feed's licence (in TransitIndexArtifact.Credits). */
  readonly sourceId: string;
  /** The feed's file, relative to the data root (`transit/RO/gtfs-ro-timisoara.json`). */
  readonly path: string;
  /** [west, south, east, north] of the feed's published stops. */
  readonly bbox: readonly number[];
  /** The first day of the feed's calendar, `yyyy-MM-dd`. */
  readonly validFrom: CalendarDate;
  /** The last day of the feed's calendar, `yyyy-MM-dd`. */
  readonly validTo: CalendarDate;
  /** How many stops the file holds. */
  readonly stops: number;
  /** How many trips the file holds. */
  readonly trips: number;
  /** The route modes it has ("bus", "tram", "trolleybus", …), sorted. */
  readonly modes: readonly string[];
}

/**
 * `transit/<CC>/index.json` (ADR-0074): the country's city transit feeds whose scheduled trips are published, one
 * file each, so the app loads only the cities in view. What the operators' static GTFS timetables plan, never where a
 * vehicle is: no delay, no live position.
 */
export interface TransitIndexArtifact {
  readonly schemaVersion: SchemaVersion;
  /** `yyyyMMdd-<first 8 hex digits of the SHA-256 of the content>`; unchanged content keeps its version. */
  readonly version: Version;
  /** The country the files belong to. */
  readonly countryCode: string;
  /** The IANA time zone the feeds' times are in ("Europe/Bucharest"). */
  readonly timeZone: string;
  /** Each feed published, with its file, extent and validity. */
  readonly feeds: readonly TransitFeedEntry[];
  /** The sources' credits (ADR-0025): every feed's source and licence. */
  readonly credits?: ArtifactCredits;
}

/** Trips of a line that the feed plans and the file does not have (ADR-0116). */
export interface TransitLeftOut {
  /** The line's name, as TransitRoute.Name; it may have no other trip in the file. */
  readonly line: string;
  /** As TransitRoute.Mode. */
  readonly mode: string;
  /**
   * "headway": the feed only says how often they run (`frequencies.txt`); "times": their published times are missing,
   * go back or give an impossible speed.
   */
  readonly reason: 'headway' | 'times';
  /** How many. */
  readonly trips: number;
  /**
   * Indexes into TransitFeedArtifact.Stops, ascending: the stops they leave from, and those only trips left out
   * serve, also where these end.
   */
  readonly stops: readonly number[];
}

/** The route, headsign, stops and way that trips share. */
export interface TransitPattern {
  /** Index into TransitFeedArtifact.Routes. */
  readonly route: number;
  /** Where the trips are bound, as the vehicle shows it; null when the feed gives none. */
  readonly headsign?: string;
  /** Indexes into TransitFeedArtifact.Stops, in order (at least two). */
  readonly stops: readonly number[];
  /**
   * Index into TransitFeedArtifact.Shapes: the line the operator publishes for these trips. Absent when there is
   * none: the way between the stops is then not known.
   */
  readonly shape?: number;
  /**
   * With Shape, one number per stop: how many metres from the line's start the first stop is, then the metres along
   * the line from each stop to the next (never negative).
   */
  readonly along?: readonly number[];
}

/** A route (a line) as the feed names it. */
export interface TransitRoute {
  /** The short name the public knows ("33"), else the long name. */
  readonly name: string;
  /** "bus", "tram", "trolleybus", "metro", "rail", "ferry", "cable" or "other" (from GTFS `route_type`). */
  readonly mode: string;
  /** The feed's route colour as `#RRGGBB`, when it gives one. */
  readonly color?: string;
}

/**
 * The dates a service runs: any date a calendar covers on its days (bit 0 Monday … bit 6 Sunday), plus the added
 * dates, minus the removed ones (GTFS `calendar_dates` types 1 and 2), all `yyyy-MM-dd`.
 */
export interface TransitService {
  readonly calendars: readonly TimetableCalendar[];
  readonly added: readonly string[];
  readonly removed: readonly string[];
}

/** A stop with its position (WGS 84) as the feed gives it. */
export interface TransitStop {
  readonly name: string;
  readonly longitude: number;
  readonly latitude: number;
  /** The feed's own `stop_id`, which a link to the stop names (ADR-0116); absent in older files. */
  readonly id?: string;
  /** The feed's `platform_code` ("2"), when it gives one: it tells poles of one name apart. */
  readonly platform?: string;
}

/** A basis indicator and the published period of it the step used (the one nearest the start year). */
export interface TwinBasisIndicator {
  readonly datasetId: string;
  readonly indicatorId: string;
  readonly period: Period;
}

/** One twin of a place. */
export interface TwinMatch {
  /** The twin's canonical id. */
  readonly id: string;
  /**
   * The Euclidean distance between the two places' percentile ranks (0–100 per basis indicator), one decimal: 0 is
   * the same start on every basis indicator.
   */
  readonly distance: number;
}

/** A place's start values and its twins. */
export interface TwinPlace {
  /** The place's canonical id (ADR-0023). */
  readonly id: string;
  /** The place's value of each basis indicator at its period, as published, in the basis order. */
  readonly values: readonly number[];
  /** The nearest places of the level, nearest first (ties by id); at most the step's count. */
  readonly twins: readonly TwinMatch[];
}

/**
 * `twins/<CC>/<level>.json` (ADR-0066): for every place of a level, the places of the same level that started from
 * the most similar position at the start year, found by the build. The start is the country's basis (population,
 * density, wealth and a few more published indicators), each at its period nearest the start year; each basis value
 * becomes a percentile rank among the level's places that have every basis value, and twins are the nearest places by
 * Euclidean distance over those ranks. A finding about places, never a verdict: no similarity percentage, no rank,
 * not coloured better or worse. A level whose file would pass 100 kB (the municipalities) is split per parent
 * (ADR-0070: optional members within contract v4): `twins/<CC>/<level>.json` is then an index with no
 * TwinsArtifact.Places and the TwinsArtifact.Parts, one per parent; each part, `twins/<CC>/<level>/<parentId>.json`,
 * holds the parent's places (TwinsArtifact.ParentId) and the start values of their twins under other parents
 * (TwinsArtifact.Others). A reader loads the index, then the part of the place's parent.
 */
export interface TwinsArtifact {
  readonly schemaVersion: SchemaVersion;
  readonly generatedAt: string;
  /** The country's ISO code. */
  readonly countryCode: string;
  /** A level id of the country. */
  readonly level: GeoLevel;
  /** The year the basis describes, as the country declares it. */
  readonly startYear: number;
  /** How far from the start year a basis indicator's period may be. */
  readonly toleranceYears: number;
  /** The basis indicators, in the order of every place's TwinPlace.Values, with the period used. */
  readonly basis: readonly TwinBasisIndicator[];
  /**
   * Places of the level (in a part: of its parent) missing at least one basis value: they have no twins and are not
   * listed.
   */
  readonly placesWithout: number;
  /** Every place with all basis values, by id (in a part: the parent's; in an index: none). */
  readonly places: readonly TwinPlace[];
  /** The sources of the basis indicators (ADR-0025). */
  readonly credits?: ArtifactCredits;
  /** An index's parts, one per parent with a compared place, by parent id; absent in a whole file and in a part. */
  readonly parts?: readonly TwinsPart[];
  /** A part's parent: every place in TwinsArtifact.Places has it as its parent; absent otherwise. */
  readonly parentId?: string;
  /**
   * A part's twins under another parent, with their start values, by id (a twin under the same parent is in
   * TwinsArtifact.Places); absent otherwise.
   */
  readonly others?: readonly TwinStart[];
}

/** One part of a level's twins split per parent: the file holding the places under one parent. */
export interface TwinsPart {
  /** The parent's canonical id. */
  readonly parentId: string;
  /** The part's path, relative to the data root: `twins/<CC>/<level>/<parentId>.json`. */
  readonly path: string;
  /** How many places of the parent the part compares. */
  readonly places: number;
  /**
   * The first 8 hex characters of the SHA-256 of the part's bytes: a reader appends it to the path so a changed part
   * is fetched anew.
   */
  readonly hash: string;
}

/** A twin under another parent than the part's: its start values, as TwinPlace.Values gives them. */
export interface TwinStart {
  /** The twin's canonical id. */
  readonly id: string;
  /** Its value of each basis indicator at its period, as published, in the basis order. */
  readonly values: readonly number[];
}

/**
 * Values up to and including UpTo (above the previous band's bound) fall in this band; the last band has no bound.
 * Rating is one of BandRating values; Label says what the band means ("Meets the 2030 EU limit").
 */
export interface ValueBand {
  readonly upTo?: number;
  readonly rating: BandRating;
  readonly label: string;
}

/** One value of a categorical indicator (ADR-0048): the integer its observations hold and its label ("PSD"). */
export interface ValueCategory {
  /** The integer the indicator's observations hold. */
  readonly code: number;
  /** The value as the source writes it. */
  readonly label: string;
  /**
   * The value's own colour, light theme, as `#rrggbb` (ADR-0048 amendment: the main parties' colours, set by the
   * owner). Null: the web app gives it a neutral qualitative slot.
   */
  readonly color?: string;
}

/** `yyyyMMdd-<first 8 hex digits of the SHA-256 of the content>` (ADR-0009): unchanged content keeps its version. */
export type Version = string;

/** A four-digit year. */
export type Year = string;
