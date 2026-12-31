/**
 * Compile-time check that the hand-written artifact interfaces mirror the published contract (ADR-0033): the types
 * generated from the JSON Schemas in schema/, which are generated from Locatrix.Domain and validated against every
 * published file by the .NET tests.
 *
 * For each pair, every file the schema allows fits the app's type (the generated type is assignable to it), and both
 * name the same members. The app's type may be more lenient (a member optional because older files lack it, a wider
 * string), never narrower or different. A failing line names its pair: bring the hand-written interface in line, or
 * change the C# record and regenerate (`dotnet run --project src/API/LocatrixApi/Locatrix.Cli -- schema`, then
 * `npm run schema:types`). `npm run schema:check` (run by build-test.sh) type-checks this file; so does the app build.
 */
import type * as Published from './generated/artifacts';
import type {
  BuildIssue,
  BuildReport,
  BuildStepIssues,
  BuildStepResult,
  IssueCount,
} from './build-report';
import type { Changelog, ChangelogEntry } from './changelog';
import type {
  AxisCombine,
  ContentAxis,
  ContentEvent,
  ContentFigure,
  ContentExamplesArtifact,
  ContentIndicator,
  ContentKpi,
  ContentRanking,
  CorrelationExample,
  CorrelationTheme,
  CountryContentArtifact,
  GapsChange,
  ClustersExample,
  DistancesExample,
  GapsExample,
  RelationsExample,
  StandoutsExample,
  GapsMeasure,
  GroupsExample,
  ContentView,
} from './content';
import type {
  Constituency,
  Legislature,
  MemberCounters,
  RepresentationArtifact,
  RepresentationMember,
} from './representation';
import type {
  TimetableArtifact,
  TimetableCalendar,
  TimetableLeg,
  TimetableOperator,
  TimetableStation,
  TimetableStop,
  TimetableTrain,
  TimetableTracks,
} from './timetable';
import type {
  TransitFeedArtifact,
  TransitFeedEntry,
  TransitIndexArtifact,
  TransitPattern,
  TransitRoute,
  TransitService,
  TransitStop,
} from './transit';
import type { OverlayTiles, OverlayTime } from './overlay-parts';
import type { SearchIndexArtifact, SearchIndexFeature, SearchIndexLayer } from './search-index';
import type {
  TimetableStopLevel,
  TimetableStopPlace,
  TimetableStopsArtifact,
} from './timetable-stops';
import type {
  IndicatorLink,
  LinkControl,
  LinkControlResult,
  LinkLevel,
  LinkMiddle,
  LinksArtifact,
  LinkSide,
  LinkChange,
  LinkWithin,
} from './links';
import type {
  CheckFinding,
  CheckPlace,
  ChecksArtifact,
  CheckSide,
  CheckSummary,
  CheckTestResult,
} from './checks';
import type {
  ArtifactCredits,
  BoundaryTiles,
  Catalog,
  CatalogDescriptions,
  CatalogDetails,
  CatalogEntryDetails,
  CatalogTexts,
  CategoryInfo,
  CountryInfo,
  CreditContent,
  CreditSource,
  DatasetInfo,
  GeoLevelInfo,
  IndicatorBand,
  IndicatorDefinition,
  IndicatorDetails,
  Licence,
  LicenceRef,
  ObservationFlag,
  OverlayCollection,
  OverlayFeature,
  OverlayInfo,
  OverlayProperty,
  OverlayStyle,
  Provenance,
  SceneIndicator,
  SceneInfo,
  LiveLayerInfo,
  SceneMeasure,
  SceneScatter,
  SceneView,
  SourceInfo,
  ValueBand,
  ValueCategory,
  CitedReference,
} from './catalog';
import type {
  BoundaryCollection,
  BoundaryFeature,
  Bounds,
  BoundsArtifact,
  GeoEntity,
  GeographyArtifact,
  PlaceCentresArtifact,
  PlaceCentresFile,
} from './geography';
import type {
  ObservationPart,
  ObservationSeries,
  ObservationsFile,
  ObservationsManifest,
  ObservationsYearFile,
} from './observations';

/** Every value of `Published` is a value of `App`. */
type Fits<Published, App> = [Published] extends [App] ? true : false;
type SameMembers<A, B> = [Exclude<keyof A, keyof B> | Exclude<keyof B, keyof A>] extends [never]
  ? true
  : false;
type Mirrors<App, Published> =
  Fits<Published, App> extends true ? SameMembers<App, Published> : false;
type Expect<T extends true> = T;

export type ContractChecks = [
  // catalog.json
  Expect<Mirrors<Catalog, Published.PublishedCatalog>>,
  Expect<Mirrors<CatalogDetails, Published.CatalogDetails>>,
  Expect<Mirrors<CatalogEntryDetails, Published.CatalogEntryDetails>>,
  Expect<Mirrors<IndicatorDetails, Published.IndicatorDetails>>,
  Expect<Mirrors<CatalogTexts, Published.CatalogTexts>>,
  Expect<Mirrors<CatalogDescriptions, Published.CatalogDescriptions>>,
  Expect<Mirrors<CategoryInfo, Published.CategoryInfo>>,
  Expect<Mirrors<CountryInfo, Published.CountryInfo>>,
  Expect<Mirrors<GeoLevelInfo, Published.GeoLevelInfo>>,
  Expect<Mirrors<BoundaryTiles, Published.BoundaryTiles>>,
  Expect<Mirrors<SourceInfo, Published.SourceInfo>>,
  Expect<Mirrors<Licence, Published.Licence>>,
  Expect<Mirrors<DatasetInfo, Published.DatasetInfo>>,
  Expect<Mirrors<IndicatorDefinition, Published.IndicatorDefinition>>,
  Expect<Mirrors<IndicatorBand, Published.IndicatorBand>>,
  Expect<Mirrors<CitedReference, Published.CitedReference>>,
  Expect<Mirrors<ValueCategory, Published.ValueCategory>>,
  Expect<Mirrors<ObservationFlag, Published.ObservationFlag>>,
  Expect<Mirrors<Provenance, Published.Provenance>>,
  Expect<Mirrors<OverlayInfo, Published.OverlayInfo>>,
  Expect<Mirrors<OverlayTiles, Published.OverlayTiles>>,
  Expect<Mirrors<OverlayTime, Published.OverlayTime>>,
  Expect<Mirrors<OverlayProperty, Published.OverlayProperty>>,
  Expect<Mirrors<ValueBand, Published.ValueBand>>,
  Expect<Mirrors<OverlayStyle, Published.OverlayStyle>>,
  Expect<Mirrors<NonNullable<OverlayStyle['categories']>[number], Published.OverlayCategory>>,
  // Credits (observation files and overlay GeoJSON)
  Expect<Mirrors<ArtifactCredits, Published.ArtifactCredits>>,
  Expect<Mirrors<LicenceRef, Published.LicenceRef>>,
  Expect<Mirrors<CreditSource, Published.CreditSource>>,
  Expect<Mirrors<CreditContent, Published.CreditContent>>,
  // geo/<CC>/entities.json, boundaries-<level>.geojson, bounds-<level>.json
  Expect<Mirrors<GeographyArtifact, Published.GeographyArtifact>>,
  Expect<Mirrors<GeoEntity, Published.GeoPlace>>,
  Expect<Mirrors<BoundaryCollection, Published.BoundaryFeatureCollection>>,
  Expect<Mirrors<BoundaryFeature, Published.BoundaryFeature>>,
  Expect<Mirrors<BoundsArtifact, Published.BoundsFile>>,
  Expect<Fits<Published.Bbox, Bounds>>,
  // geo/<CC>/centres.json
  Expect<Mirrors<PlaceCentresArtifact, Published.PlaceCentresArtifact>>,
  Expect<Mirrors<PlaceCentresFile, Published.PlaceCentresFile>>,
  // datasets/<id>/observations.json (one file or a manifest) and years/<yyyy>.json
  Expect<Mirrors<ObservationsFile, Published.ObservationsFile>>,
  Expect<Mirrors<ObservationsManifest, Published.ObservationsManifest>>,
  Expect<Mirrors<ObservationsYearFile, Published.ObservationsYearPart>>,
  Expect<Mirrors<ObservationPart, Published.ObservationPart>>,
  Expect<Mirrors<ObservationSeries, Published.ObservationSeries>>,
  // overlays/<id>/features.geojson
  Expect<Mirrors<OverlayCollection, Published.OverlayFeatureCollection>>,
  Expect<Mirrors<OverlayFeature, Published.OverlayFeature>>,
  // build-report.json
  Expect<Mirrors<BuildReport, Published.BuildReport>>,
  Expect<Mirrors<BuildStepResult, Published.BuildStepResult>>,
  Expect<Mirrors<BuildIssue, Published.BuildIssue>>,
  Expect<Mirrors<IssueCount, Published.IssueCount>>,
  // build-report/<step id>.json
  Expect<Mirrors<BuildStepIssues, Published.BuildStepIssues>>,
  // changelog.json
  Expect<Mirrors<Changelog, Published.ChangelogArtifact>>,
  Expect<Mirrors<ChangelogEntry, Published.ChangelogEntry>>,
  Expect<Mirrors<SceneInfo, Published.SceneInfo>>,
  Expect<Mirrors<LiveLayerInfo, Published.LiveLayerInfo>>,
  Expect<Mirrors<SceneView, Published.SceneView>>,
  Expect<Mirrors<SceneIndicator, Published.SceneIndicator>>,
  Expect<Mirrors<SceneScatter, Published.SceneScatter>>,
  Expect<Mirrors<SceneMeasure, Published.SceneMeasure>>,
  Expect<Mirrors<ChecksArtifact, Published.ChecksArtifact>>,
  Expect<Mirrors<CheckFinding, Published.CheckFinding>>,
  Expect<Mirrors<CheckSide, Published.CheckSide>>,
  Expect<Mirrors<CheckSummary, Published.CheckSummary>>,
  Expect<Mirrors<CheckTestResult, Published.CheckTestResult>>,
  Expect<Mirrors<CheckPlace, Published.CheckPlace>>,
  // links.json (ADR-0058)
  Expect<Mirrors<LinksArtifact, Published.LinksArtifact>>,
  Expect<Mirrors<LinkLevel, Published.LinkLevel>>,
  Expect<Mirrors<LinkControl, Published.LinkControl>>,
  Expect<Mirrors<LinkSide, Published.LinkSide>>,
  Expect<Mirrors<IndicatorLink, Published.IndicatorLink>>,
  Expect<Mirrors<LinkControlResult, Published.LinkControlResult>>,
  Expect<Mirrors<LinkMiddle, Published.LinkMiddle>>,
  Expect<Mirrors<LinkWithin, Published.LinkWithin>>,
  Expect<Mirrors<LinkChange, Published.LinkChange>>,
  // representation/<CC>.json
  Expect<Mirrors<RepresentationArtifact, Published.RepresentationArtifact>>,
  Expect<Mirrors<Legislature, Published.Legislature>>,
  Expect<Mirrors<Constituency, Published.Constituency>>,
  Expect<Mirrors<RepresentationMember, Published.RepresentationMember>>,
  Expect<Mirrors<MemberCounters, Published.MemberCounters>>,
  // timetables/<CC>.json
  Expect<Mirrors<TimetableArtifact, Published.TimetableArtifact>>,
  Expect<Mirrors<TimetableOperator, Published.TimetableOperator>>,
  Expect<Mirrors<TimetableStation, Published.TimetableStation>>,
  Expect<Mirrors<TimetableTrain, Published.TimetableTrain>>,
  Expect<Mirrors<TimetableCalendar, Published.TimetableCalendar>>,
  Expect<Mirrors<TimetableStop, Published.TimetableStop>>,
  // timetables/<CC>.tracks.json (ADR-0110)
  Expect<Mirrors<TimetableTracks, Published.TimetableTracks>>,
  Expect<Mirrors<TimetableLeg, Published.TimetableLeg>>,
  // transit/<CC>/index.json and transit/<CC>/<feed>.json (ADR-0074)
  Expect<Mirrors<TransitIndexArtifact, Published.TransitIndexArtifact>>,
  Expect<Mirrors<TransitFeedEntry, Published.TransitFeedEntry>>,
  Expect<Mirrors<TransitFeedArtifact, Published.TransitFeedArtifact>>,
  Expect<Mirrors<TransitRoute, Published.TransitRoute>>,
  Expect<Mirrors<TransitService, Published.TransitService>>,
  Expect<Mirrors<TransitStop, Published.TransitStop>>,
  Expect<Mirrors<TransitPattern, Published.TransitPattern>>,
  // timetable-stops/<CC>.json
  Expect<Mirrors<TimetableStopsArtifact, Published.TimetableStopsArtifact>>,
  Expect<Mirrors<TimetableStopLevel, Published.TimetableStopLevel>>,
  Expect<Mirrors<TimetableStopPlace, Published.TimetableStopPlace>>,
  // search/<CC>/features.json (ADR-0075)
  Expect<Mirrors<SearchIndexArtifact, Published.SearchIndexArtifact>>,
  Expect<Mirrors<SearchIndexLayer, Published.SearchIndexLayer>>,
  Expect<Mirrors<SearchIndexFeature, Published.SearchIndexFeature>>,
  // content/<CC>.json and content/<CC>.examples.json (ADR-0063)
  Expect<Mirrors<CountryContentArtifact, Published.CountryContentArtifact>>,
  Expect<Mirrors<ContentExamplesArtifact, Published.ContentExamplesArtifact>>,
  Expect<Mirrors<ContentIndicator, Published.ContentIndicator>>,
  Expect<Mirrors<ContentAxis, Published.ContentAxis>>,
  Expect<Mirrors<AxisCombine, Published.AxisCombine>>,
  Expect<Mirrors<ContentKpi, Published.ContentKpi>>,
  Expect<Mirrors<ContentRanking, Published.ContentRanking>>,
  // The optional `events` member (ADR-0093).
  Expect<Mirrors<ContentEvent, Published.ContentEvent>>,
  Expect<Mirrors<ContentView, Published.ContentView>>,
  Expect<Mirrors<ContentFigure, Published.ContentFigure>>,
  Expect<Mirrors<CorrelationExample, Published.CorrelationExample>>,
  Expect<Mirrors<GroupsExample, Published.GroupsExample>>,
  // Wave 21: the optional `gaps` member (ADR-0070).
  Expect<Mirrors<GapsExample, Published.GapsExample>>,
  // The optional members of the other tabs' examples (ADR-0145).
  Expect<Mirrors<ClustersExample, Published.ClustersExample>>,
  Expect<Mirrors<StandoutsExample, Published.StandoutsExample>>,
  Expect<Mirrors<RelationsExample, Published.RelationsExample>>,
  Expect<Mirrors<DistancesExample, Published.DistancesExample>>,
  Expect<Fits<Published.GapsMeasure, GapsMeasure>>,
  Expect<Fits<GapsMeasure, Published.GapsMeasure>>,
  Expect<Fits<Published.GapsChange, GapsChange>>,
  Expect<Fits<GapsChange, Published.GapsChange>>,
  // The build checks a theme against the same list the app filters by.
  Expect<Fits<Published.CorrelationTheme, CorrelationTheme>>,
  Expect<Fits<CorrelationTheme, Published.CorrelationTheme>>,
];
