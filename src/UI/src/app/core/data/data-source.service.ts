import { Observable, of, throwError } from 'rxjs';
import { BuildFreshness, BuildReport, BuildStepIssues } from '../../interfaces/build-report';
import {
  Catalog,
  CatalogDetails,
  IndicatorDescriptions,
  OverlayCollection,
} from '../../interfaces/catalog';
import { Changelog } from '../../interfaces/changelog';
import { ContentExamplesArtifact, CountryContentArtifact } from '../../interfaces/content';
import { ChecksArtifact } from '../../interfaces/checks';
import { LinksArtifact } from '../../interfaces/links';
import {
  BoundaryCollection,
  BoundsArtifact,
  GeoLevel,
  GeographyArtifact,
  PlaceCentresArtifact,
} from '../../interfaces/geography';
import {
  ObservationPart,
  ObservationsArtifact,
  ObservationsManifest,
  ObservationsYearPart,
} from '../../interfaces/observations';
import { ItemsArtifact } from '../../interfaces/items';
import { PlaceArtifact, WholePlace } from '../../interfaces/place';
import { RepresentationArtifact } from '../../interfaces/representation';
import { TimetableArtifact, TimetableTracks } from '../../interfaces/timetable';
import { TimetableStopsArtifact } from '../../interfaces/timetable-stops';
import { TransitFeed, TransitIndexArtifact } from '../../interfaces/transit';
import { KnowledgeArtifact } from '../../interfaces/knowledge';
import { SearchIndexArtifact } from '../../interfaces/search-index';
import { PeersArtifact } from '../../interfaces/peers';
import { TwinsArtifact, TwinsPart } from '../../interfaces/twins';
import { ClustersArtifact } from '../../interfaces/clusters';
import {
  RelationsArtifact,
  RelationsContextArtifact,
  RelationsEarlierArtifact,
  RelationsEarlierFile,
} from '../../interfaces/relations';
import { StandoutsArtifact } from '../../interfaces/standouts';
import { GapsSeriesArtifact, GapsSeriesFile, GapsSeriesIndex } from '../../interfaces/gaps-series';

/**
 * Port for all platform data. Milestone 1 implementation: {@link StaticDataSource} (published JSON files).
 * Milestone 2 adds an API-backed implementation; components depend only on this abstraction.
 */
export abstract class LocatrixDataSource {
  /** The core catalog (ADR-0044) with its texts in the build's language; loaded by every page. */
  abstract catalog(): Observable<Catalog>;
  /**
   * Each dataset's and overlay's source URLs and notes (`catalog-details.json`, ADR-0044), notes in the build's
   * language: loaded on first need and cached; an error when they belong to another build than the catalog.
   */
  abstract catalogDetails(): Observable<CatalogDetails>;
  /**
   * One dataset's indicator descriptions in the build's language (ADR-0044, wave 15 amendment:
   * `catalog-descriptions/`), for a page that shows a description without the details: loaded on first need per
   * dataset and cached; an error when they belong to another build than the catalog.
   */
  abstract descriptions(datasetId: string): Observable<IndicatorDescriptions>;
  abstract geography(countryCode: string): Observable<GeographyArtifact>;
  abstract boundaries(countryCode: string, level: GeoLevel): Observable<BoundaryCollection>;
  /** Each place's bounding box at a level published as vector tiles (ADR-0016 amendment). */
  abstract boundaryBounds(countryCode: string, level: GeoLevel): Observable<BoundsArtifact>;
  /** Where people live in each lowest-level place (ADR-0105); an error when the catalog names no such file. */
  placeCentres(countryCode: string): Observable<PlaceCentresArtifact> {
    return throwError(() => new Error(`No place centres published for ${countryCode}`));
  }
  /** All of a dataset's observations (a dataset published per year is joined). */
  abstract observations(datasetId: string): Observable<ObservationsArtifact>;
  /**
   * The observations file as published: the rows, or for a dataset published per year its manifest (ADR-0009,
   * 2026-12-03 amendment). A source that never splits returns the rows.
   */
  observationsFile(datasetId: string): Observable<ObservationsArtifact | ObservationsManifest> {
    return this.observations(datasetId);
  }
  /** One year's file of a dataset published per year. Called again for a year already read: cache it if fetching costs. */
  observationPart(
    manifest: ObservationsManifest,
    part: ObservationPart,
  ): Observable<ObservationsYearPart> {
    return throwError(() => new Error(`${manifest.datasetId}: no file for ${part.year}`));
  }
  /**
   * One place's file (ADR-0037), when the catalog lists place files for its country and level
   * (`CountryInfo.places`). Callers check that first and otherwise read the datasets; the default has none.
   */
  place(countryCode: string, level: GeoLevel, placeId: string): Observable<PlaceArtifact> {
    return throwError(() => new Error(`${countryCode}: no place file for ${level} ${placeId}`));
  }
  /**
   * The place with the credits entries of its datasets, for its JSON download only: they are in another file, read on the
   * first call. An error when they cannot be read or are of another build, never a place without them.
   */
  wholePlace(file: PlaceArtifact): Observable<WholePlace> {
    return throwError(() => new Error(`No contents for the place file of ${file.id}`));
  }
  /**
   * The records of one indicator behind a dataset's counts (ADR-0083), read from the files of the given parts only
   * (`DatasetItems.parts`, chosen with `itemParts`) and joined; no entries when none of the parts has a file, an
   * error where the dataset publishes no records.
   */
  items(
    datasetId: string,
    indicatorId: string,
    parts: readonly string[],
  ): Observable<Pick<ItemsArtifact, 'entries'>> {
    return throwError(
      () => new Error(`${datasetId}/${indicatorId} (${parts.length} parts): no records published`),
    );
  }
  abstract overlay(overlayId: string): Observable<OverlayCollection>;
  abstract buildReport(): Observable<BuildReport>;
  /** When each build step's sources were last checked (`build-freshness.json`): the report's dates, without the report. */
  abstract freshness(): Observable<BuildFreshness>;
  /** The issues of one step of the build report kept in their own file (`issuesFile`, with the build's query). */
  abstract buildStepIssues(url: string): Observable<BuildStepIssues>;
  /** What changed in the published data, newest first (ADR-0034 amendment); an error where none is published. */
  abstract changelog(): Observable<Changelog>;
  /** The two-source checks (`checks.json`, ADR-0042); an error where none is published. */
  checks(): Observable<ChecksArtifact> {
    return throwError(() => new Error('No two-source checks published'));
  }
  /** The strongest links between indicators found by the build (`links.json`, ADR-0058); an error where none is published. */
  links(): Observable<LinksArtifact> {
    return throwError(() => new Error('No links published'));
  }
  /** The deputies per legislature and constituency (`representation/<CC>.json`, ADR-0048); an error where none is published. */
  representation(countryCode: string): Observable<RepresentationArtifact> {
    return throwError(() => new Error(`${countryCode}: no representation published`));
  }
  /**
   * The places that started alike at a level (`twins/<CC>/<level>.json`, ADR-0066); an error where none is published (a
   * country without a twins basis, or a level it does not compare).
   */
  twins(countryCode: string, level: GeoLevel): Observable<TwinsArtifact> {
    return throwError(() => new Error(`${countryCode}: no twins published for ${level}`));
  }
  /**
   * One part of a level's twins split per parent (the `parts` of its `twins/<CC>/<level>.json` index, wave F2): the
   * parent's places with their twins' start values.
   */
  twinsPart(part: TwinsPart): Observable<TwinsArtifact> {
    return throwError(() => new Error(`${part.path}: no twins part published`));
  }
  /**
   * The traits and measures of a level's places (`peers/<CC>/<level>.json`, ADR-0147); an error where none is published (a
   * country without the view `similar-places`, or another level).
   */
  peers(countryCode: string, level: GeoLevel): Observable<PeersArtifact> {
    return throwError(() => new Error(`${countryCode}: no peers published for ${level}`));
  }
  /**
   * The neighbours of a level's places and every tested indicator's global Moran's I (`clusters/<CC>/<level>.json`,
   * ADR-0086); an error where none is published.
   */
  clusters(countryCode: string, level: GeoLevel): Observable<ClustersArtifact> {
    return throwError(() => new Error(`${countryCode}: no clusters published for ${level}`));
  }
  /**
   * What each place of a level stands out on for its size and wealth (`standouts/<CC>/<level>.json`, ADR-0087); an
   * error where none is published.
   */
  standouts(countryCode: string, level: GeoLevel): Observable<StandoutsArtifact> {
    return throwError(() => new Error(`${countryCode}: no stand-outs published for ${level}`));
  }
  /**
   * The latest values of every tested indicator of a level over one list of places (`relations/<CC>/<level>.json`,
   * ADR-0090); an error where none is published.
   */
  relations(countryCode: string, level: GeoLevel): Observable<RelationsArtifact> {
    return throwError(() => new Error(`${countryCode}: no relations published for ${level}`));
  }
  /**
   * What the evidence of one pair needs of a level's relations (`relations/<CC>/<level>.context.json`, ADR-0091); null
   * where none is published, an error where it could not be read.
   */
  relationsContext(
    countryCode: string,
    level: GeoLevel,
  ): Observable<RelationsContextArtifact | null>;
  relationsContext(): Observable<RelationsContextArtifact | null> {
    return of(null);
  }
  /** One indicator's values at its earlier period, as the context names the file; an error where it is missing or another. */
  relationsEarlier(file: RelationsEarlierFile): Observable<RelationsEarlierArtifact> {
    return throwError(() => new Error(`${file.path}: no earlier values published`));
  }
  /**
   * Which datasets have their Gaps measures over time published (`gaps/<CC>/index.json`, wave F3); an error where none
   * is published (the Gaps tab then reads every yearly file).
   */
  gapsSeriesIndex(countryCode: string): Observable<GapsSeriesIndex> {
    return throwError(() => new Error(`${countryCode}: no Gaps series published`));
  }
  /** One dataset's Gaps measures at one level, as the index lists it; an error where none is published. */
  gapsSeries(file: GapsSeriesFile): Observable<GapsSeriesArtifact> {
    return throwError(() => new Error(`${file.path}: no Gaps series published`));
  }
  /** The scheduled trains (`timetables/<CC>.json`, ADR-0051); an error where none is published. */
  timetable(countryCode: string): Observable<TimetableArtifact> {
    return throwError(() => new Error(`${countryCode}: no timetable published`));
  }
  /** The railway tracks its trains run on (`timetables/<CC>.tracks.json`, ADR-0110); an error where none is published. */
  timetableTracks(countryCode: string): Observable<TimetableTracks> {
    return throwError(() => new Error(`${countryCode}: no tracks published`));
  }
  /** Which places hold a timetable stop (`timetable-stops/<CC>.json`); an error where none is published. */
  timetableStops(countryCode: string): Observable<TimetableStopsArtifact> {
    return throwError(() => new Error(`${countryCode}: no timetable stops published`));
  }
  /** The city transit feeds (`transit/<CC>/index.json`, ADR-0074); an error where none is published. */
  transitIndex(countryCode: string): Observable<TransitIndexArtifact> {
    return throwError(() => new Error(`${countryCode}: no city transit published`));
  }
  /** One city's scheduled trips, by the `path` its index entry gives (ADR-0074). */
  transitFeed(path: string): Observable<TransitFeed> {
    return throwError(() => new Error(`${path}: no city transit published`));
  }
  /** The named features of the country's point overlays (`search/<CC>/features.json`, ADR-0075); an error where none is published. */
  searchIndex(countryCode: string): Observable<SearchIndexArtifact> {
    return throwError(() => new Error(`${countryCode}: no search index published`));
  }
  /** What the country's indicators measure and how they connect (`knowledge/<CC>.json`, ADR-0100); an error where none is published. */
  knowledge(countryCode: string): Observable<KnowledgeArtifact> {
    return throwError(() => new Error(`${countryCode}: no knowledge published`));
  }
  /**
   * The country's dashboard and level words (`content/<CC>.json`, ADR-0063); an error where none is published, and the
   * pages then use the catalog's words and headline indicators.
   */
  content(countryCode: string): Observable<CountryContentArtifact> {
    return throwError(() => new Error(`${countryCode}: no content published`));
  }
  /**
   * The country's example questions of Analytics in `language` (`content/<CC>.examples.<language>.json`, ADR-0065), the
   * English ones where the content names no file of that language; an error where none is published.
   */
  contentExamples(countryCode: string, language: string): Observable<ContentExamplesArtifact> {
    return throwError(
      () => new Error(`${countryCode}: no example questions published (${language})`),
    );
  }
  /** Absolute URL for downloading a published artifact as-is. */
  abstract artifactUrl(relativePath: string): string;
}
