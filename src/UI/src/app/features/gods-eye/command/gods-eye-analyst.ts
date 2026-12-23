import { DestroyRef, inject, signal } from '@angular/core';
import {
  catchError,
  defaultIfEmpty,
  forkJoin,
  map,
  Observable,
  of,
  Subscription,
  switchMap,
  take,
} from 'rxjs';
import { formatPeriod, formatValue } from '../../../core/i18n/format';
import { lowerFirst } from '../../../core/i18n/text';
import { LocatrixDataSource } from '../../../core/data/data-source.service';
import { CatalogStore, IndicatorOption } from '../../../core/stores/catalog-store.service';
import { ContentStore } from '../../../core/stores/content-store.service';
import { MAP_GAPS_VIEW } from '../../../core/stores/country-content';
import { GeographyStore } from '../../../core/stores/geography-store.service';
import {
  OverlayCollection,
  OverlayInfo,
  indicatorKey,
  parseIndicatorKey,
  SourceInfo,
} from '../../../interfaces/catalog';
import { GeoLevel } from '../../../interfaces/geography';
import { rankedValues, splitCoverageGaps } from '../../../shared/analytics/coverage-gaps';
import { valueFlag } from '../../../shared/analytics/flags';
import { ObservationIndex } from '../../../shared/analytics/observation-index';
import { ObservationStore } from '../../../shared/analytics/observation-store.service';
import {
  isCategorical,
  isRanked,
  sensitivityNote,
  traitFormat,
  rankDirection,
} from '../../../shared/indicators/indicator-traits';
import { boxCentre } from '../../../shared/map/geometry';
import { centreRule, centreSources, levelCentres } from '../../../shared/map/place-centres';
import { drawsFile, overlayYears, YearFilter, yearFilter } from '../../../shared/map/overlay-time';
import { GodsEyeBoundaries } from '../gods-eye-boundaries.service';
import { GodsEyeCamera } from '../gods-eye-camera.service';
import { GodsEyeLayerChoice } from '../gods-eye-layer-choice.service';
import { DETAIL_ZOOM, GodsEyeLevels } from '../gods-eye-levels.service';
import { GodsEyeOverlays } from '../gods-eye-overlays.service';
import { GodsEyePanels } from '../gods-eye-panels.service';
import { GodsEyeSelection } from '../gods-eye-selection.service';
import { GodsEyeValues } from '../gods-eye-values.service';
import { GodsEyeViewport } from '../gods-eye-viewport.service';
import {
  AnalystAnswer,
  AnswerRow,
  compareAnswer,
  countAnswer,
  layerNotCounted,
  loadFailed,
  nearestAnswer,
  nearestUnknown,
  noPeriod,
  notAtLevel,
  notRanked,
  noView,
  rankAnswer,
  ShowOnMap,
  unanswered,
  valueAnswer,
} from './analyst-answer';
import { countPoints, nearestPoints, pickPeriod } from './analyst-geometry';
import { AnalystQuestion, AnalystWhere } from './analyst-parser';
import { EVERY_KIND } from './analyst-text';
import { LayerGaps, layerGaps, noneAt } from './map-gaps';
import { placeRegion, withBoundarySource } from './place-region';
import { PlaceNames } from '../../../shared/geography/place-names';

/** The question asked and its answer: null while the data loads. */
export interface AnalystState {
  readonly question: AnalystQuestion;
  readonly answer: AnalystAnswer | null;
}

/**
 * Answers the command box's analyst questions (wave C, ADR-0075) from what the page has loaded or can load: an
 * overlay's GeoJSON (switching the layer on, said so), a level's boundaries or a tiled level's bounds, a dataset's
 * outline and one period's observations. A new question drops the load of the one before. Needs an injection context.
 */
export class GodsEyeAnalyst {
  private readonly catalog = inject(CatalogStore);
  private readonly content = inject(ContentStore);
  private readonly geography = inject(GeographyStore);
  private readonly placeNames = inject(PlaceNames);
  private readonly observations = inject(ObservationStore);
  private readonly dataSource = inject(LocatrixDataSource);
  private readonly overlays = inject(GodsEyeOverlays);
  private readonly viewport = inject(GodsEyeViewport);
  private readonly boundaries = inject(GodsEyeBoundaries);
  private readonly levels = inject(GodsEyeLevels);
  private readonly choice = inject(GodsEyeLayerChoice);
  private readonly values = inject(GodsEyeValues);
  private readonly selection = inject(GodsEyeSelection);
  private readonly camera = inject(GodsEyeCamera);
  private readonly panels = inject(GodsEyePanels);
  private loading: Subscription | null = null;

  /** The question being answered and its answer; null before a question (or after `clear`). */
  readonly state = signal<AnalystState | null>(null);

  constructor() {
    inject(DestroyRef).onDestroy(() => this.loading?.unsubscribe());
  }

  /** Answers a question; `done` gets the answer once it is shown (to say it once). */
  ask(question: AnalystQuestion, done: (answer: AnalystAnswer) => void = () => undefined): void {
    this.clear();
    this.state.set({ question, answer: null });
    this.loading = this.answer(question)
      .pipe(take(1))
      .subscribe({
        next: (answer) => {
          this.state.set({ question, answer });
          done(answer);
        },
        error: () => {
          const answer = loadFailed();
          this.state.set({ question, answer });
          done(answer);
        },
      });
  }

  clear(): void {
    this.loading?.unsubscribe();
    this.loading = null;
    this.state.set(null);
  }

  /** "Show on map": the place (coloured by the indicator), the layer, or the feature the answer names. */
  show(target: ShowOnMap): void {
    switch (target.kind) {
      case 'overlay':
        this.overlays.toggleOverlay(target.overlayId, true);
        break;
      case 'place':
        if (target.overlayId) {
          this.overlays.toggleOverlay(target.overlayId, true);
        }
        if (target.indicatorKey) {
          this.choice.setLayer(target.indicatorKey);
        }
        if (target.period) {
          this.values.selectedPeriod.set(target.period);
        }
        this.selection.goToPlace(target.placeId);
        break;
      case 'feature': {
        this.overlays.toggleOverlay(target.layerId, true);
        this.selection.selectFeature({ layerId: target.layerId, featureId: target.featureId });
        const [lng, lat] = target.position;
        const zoom = Math.max(this.levels.currentView()?.zoom ?? 0, DETAIL_ZOOM + 1);
        this.camera.map()?.fitBox([lng, lat, lng, lat], this.panels.fitPadding(true), zoom, zoom);
        break;
      }
    }
  }

  private answer(question: AnalystQuestion): Observable<AnalystAnswer> {
    switch (question.kind) {
      case 'count':
        return this.count(question);
      case 'nearest':
        return this.nearest(question);
      case 'rank':
        return this.rank(question);
      case 'value':
        return this.value(question);
      case 'compare':
        return this.compare(question);
    }
  }

  // ── Layers ──

  /**
   * A point layer's GeoJSON (the loaded file, or one fetch, switching the layer on), its year filter, and why it
   * cannot be read (a layer or a year only its tiles hold, lines or areas, a year it lacks).
   */
  private layerData(
    id: string,
    year: string | null,
  ):
    | {
        readonly info: OverlayInfo;
        readonly file: Observable<OverlayCollection>;
        readonly filter: YearFilter | undefined;
        readonly switchedOn: boolean;
        readonly everyKind: string | null;
      }
    | AnalystAnswer {
    const entry = this.overlays.overlayEntries().find((e) => e.info.id === id);
    if (!entry) {
      return loadFailed();
    }
    const info = entry.info;
    const sources = this.catalog.sources(info.sourceIds);
    if (info.geometry !== 'point') {
      return layerNotCounted(info, 'notPoints', sources);
    }
    const years = overlayYears(info);
    if (year && years.length > 0 && !years.includes(year)) {
      return noPeriod(info.title, year, years, sources);
    }
    const shownYear = year && years.includes(year) ? year : entry.year;
    if (!drawsFile(info, shownYear)) {
      return layerNotCounted(info, 'tiles', sources);
    }
    const switchedOn = !entry.active;
    if (switchedOn) {
      this.overlays.toggleOverlay(id, true);
    }
    const loaded = this.overlays.loadedFile(id);
    return {
      info,
      file: loaded
        ? of(loaded)
        : this.dataSource.overlay(id).pipe(map((file) => this.overlays.named()(file))),
      filter: yearFilter(info, shownYear),
      switchedOn,
      everyKind: entry.hidden.length > 0 ? EVERY_KIND : null,
    };
  }

  /** What a layer is known to lack, for a question about its points (ADR-0102). */
  private gapsOf(info: OverlayInfo): LayerGaps | null {
    return layerGaps(this.content.view(MAP_GAPS_VIEW), info.id);
  }

  /** What another source counts, over 0, where the layer shows nothing; none also when its figures cannot be read. */
  private countedAt(
    gaps: LayerGaps,
    level: GeoLevel,
    placeId: string,
  ): Observable<readonly { readonly row: AnswerRow; readonly sources: readonly SourceInfo[] }[]> {
    const counts = gaps.counts.flatMap((ref) => this.option(indicatorKey(ref)) ?? []);
    return forkJoin(
      counts.map((option) =>
        this.periodValues(option, level, new Set([placeId]), null).pipe(
          map((loaded) => {
            if ('answered' in loaded) {
              return [];
            }
            const value = loaded.index.value(option.indicator.id, placeId, loaded.period);
            const row = {
              label: option.indicator.name,
              value: this.format(option)(value ?? 0),
              detail: formatPeriod(loaded.period),
            };
            return value ? [{ row, sources: this.catalog.sources(option.dataset.sourceIds) }] : [];
          }),
          catchError(() => of([])),
        ),
      ),
    ).pipe(
      map((rows) => rows.flat()),
      defaultIfEmpty([]),
    );
  }

  private count(q: Extract<AnalystQuestion, { kind: 'count' }>): Observable<AnalystAnswer> {
    const data = this.layerData(q.layer.id, q.year);
    if ('answered' in data) {
      return of(data);
    }
    const { info, filter, switchedOn } = data;
    const layerSources = this.catalog.sources(info.sourceIds);
    const year = filter?.prefix ?? null;
    const gaps = [this.gapsOf(info)?.why, data.everyKind].filter((t) => t).join(' ');
    if (q.where.kind === 'view') {
      const box = this.viewport.box();
      if (!box) {
        return of(noView());
      }
      return data.file.pipe(
        map((file) =>
          countAnswer({
            layer: info,
            ...countPoints(file, { kind: 'box', box }, filter),
            where: { kind: 'view' },
            year,
            sources: layerSources,
            switchedOn,
            gaps,
          }),
        ),
      );
    }
    const place = q.where.place;
    return forkJoin([data.file, placeRegion(this.geography, this.catalog, place.id)]).pipe(
      map(([file, placed]) => {
        if (!placed?.region) {
          return this.noBoundary(place.label);
        }
        const sources = withBoundarySource(this.catalog, layerSources, placed.level);
        return countAnswer({
          layer: info,
          ...countPoints(file, placed.region, filter),
          where: {
            kind: 'place',
            id: place.id,
            name: place.label,
            byBox: placed.region.kind === 'box',
          },
          year,
          sources,
          switchedOn,
          gaps,
        });
      }),
    );
  }

  private nearest(q: Extract<AnalystQuestion, { kind: 'nearest' }>): Observable<AnalystAnswer> {
    const data = this.layerData(q.layer.id, null);
    if ('answered' in data) {
      return of(data);
    }
    const { info, filter, switchedOn } = data;
    const layerSources = this.catalog.sources(info.sourceIds);
    const year = filter?.prefix ?? null;
    const gaps = this.gapsOf(info);
    const from: AnalystWhere = q.from;
    if (from.kind === 'view') {
      const box = this.viewport.box();
      if (!box) {
        return of(noView());
      }
      return data.file.pipe(
        map((file) =>
          nearestAnswer({
            layer: info,
            from: { kind: 'view' },
            ...nearestPoints(file, boxCentre(box), filter),
            year,
            sources: layerSources,
            switchedOn,
            gaps: gaps?.why,
          }),
        ),
      );
    }
    const place = from.place;
    const level = this.geography.entity(place.id)?.level;
    if (!level) {
      return of(this.noBoundary(place.label));
    }
    return forkJoin([data.file, levelCentres(this.geography, this.catalog, level)]).pipe(
      switchMap(([file, centres]) => {
        const centre = centres.get(place.id);
        if (!centre) {
          return of(this.noBoundary(place.label));
        }
        const answer = nearestAnswer({
          layer: info,
          from: { kind: 'place', name: place.label, how: centreRule(this.catalog, level) },
          ...nearestPoints(file, centre, filter),
          year,
          sources: [...new Set([...layerSources, ...centreSources(this.catalog, level)])],
          switchedOn,
          gaps: gaps?.why,
        });
        const levelOf = (id: string) => this.geography.entity(id)?.level;
        if (!gaps?.missing || !noneAt(file, { id: place.id, level }, levelOf)) {
          return of(answer);
        }
        // Known to be missing in this very place: a distance to the next one on the map would mislead.
        return this.countedAt(gaps, level, place.id).pipe(
          map((counts) =>
            counts.length > 0
              ? nearestUnknown({
                  layer: info,
                  place: place.label,
                  missing: gaps.missing,
                  gaps: gaps.why,
                  counts: counts.map((c) => c.row),
                  sources: [...new Set([...counts.flatMap((c) => c.sources), ...layerSources])],
                  switchedOn,
                })
              : answer,
          ),
        );
      }),
    );
  }

  private noBoundary(name: string): AnalystAnswer {
    return unanswered(
      $localize`:Answer of the command box when a place has no outline to count or measure in; place is its name@@analyst.answer.noBoundary:${name}:place: has no outline on this map to count or measure in.`,
    );
  }

  // ── Indicators ──

  private option(key: string): IndicatorOption | undefined {
    return this.catalog.indicatorOption(parseIndicatorKey(key));
  }

  /** How the app prints the indicator's values (unit, decimals, a category's label). */
  private format(option: IndicatorOption): (value: number) => string {
    const { unit, decimals } = option.indicator;
    return traitFormat(option.indicator, (v: number) => formatValue(v, unit, decimals));
  }

  /** The indicator's periods at a level (sorted), then the observations of the period the question means. */
  private periodValues(
    option: IndicatorOption,
    level: GeoLevel,
    places: ReadonlySet<string>,
    year: string | null,
  ): Observable<{ period: string; index: ObservationIndex } | AnalystAnswer> {
    const sources = this.catalog.sources(option.dataset.sourceIds);
    return this.observations.outline(option.dataset.id).pipe(
      take(1),
      switchMap((outline) => {
        const periods = outline.periods(option.indicator.id, level, places);
        const period = pickPeriod(periods, year, option.indicator);
        if (!period) {
          return of(noPeriod(option.indicator.name, year ?? '', periods, sources));
        }
        return this.observations
          .years(option.dataset.id, [period])
          .pipe(map((index) => ({ period, index })));
      }),
    );
  }

  private unknownIndicator(): Observable<AnalystAnswer> {
    return of(loadFailed());
  }

  private rank(q: Extract<AnalystQuestion, { kind: 'rank' }>): Observable<AnalystAnswer> {
    const option = this.option(q.indicator.key);
    if (!option) {
      return this.unknownIndicator();
    }
    const { dataset, indicator } = option;
    const sources = this.catalog.sources(dataset.sourceIds);
    if (!isRanked(indicator)) {
      const why = isCategorical(indicator)
        ? $localize`:Why a categorical indicator (the mayor's party) is not ranked@@analyst.answer.categorical:Its values are categories, not numbers.`
        : sensitivityNote(indicator);
      return of(notRanked(indicator, why, sources));
    }
    const fill = this.boundaries.fillLevel();
    const asked = this.levels.boundaryLevels().find((l) => l === q.level?.id);
    const level =
      asked ??
      (fill && dataset.geoLevels.includes(fill)
        ? fill
        : this.levels.boundaryLevels().find((l) => dataset.geoLevels.includes(l)));
    if (!level || !dataset.geoLevels.includes(level)) {
      return of(this.notAtLevel(option, this.catalog.levelName(level ?? fill), sources));
    }
    const ids = new Set(this.geography.atLevel(level).map((e) => e.id));
    return this.periodValues(option, level, ids, q.year).pipe(
      map((loaded) => {
        if ('answered' in loaded) {
          return loaded;
        }
        const { period, index } = loaded;
        const split = splitCoverageGaps(
          index.valuesAt(indicator.id, period, ids),
          index,
          dataset,
          indicator.id,
          period,
        );
        return rankAnswer({
          key: option.key,
          datasetId: dataset.id,
          indicator,
          period,
          format: this.format(option),
          sources,
          end: q.end,
          n: q.n,
          direction: rankDirection(indicator),
          place: lowerFirst(this.catalog.levelName(level)),
          places: lowerFirst(this.catalog.levelPlural(level)),
          values: rankedValues(split),
          small: split.small?.size ?? 0,
          gaps: split.gaps.size,
          gapLabels: split.labels,
          name: (id) => this.placeNames.name(id),
        });
      }),
    );
  }

  private notAtLevel(
    option: IndicatorOption,
    levelName: string,
    sources: readonly SourceInfo[],
  ): AnalystAnswer {
    return notAtLevel(
      option.indicator.name,
      levelName,
      option.dataset.geoLevels
        .filter((l) => this.levels.boundaryLevels().includes(l))
        .map((l) => this.catalog.levelName(l)),
      sources,
    );
  }

  /** The value's flag in words, or null. */
  private flagText(
    option: IndicatorOption,
    index: ObservationIndex,
    id: string,
    period: string,
  ): string | null {
    return valueFlag(option.dataset, index.flag(option.indicator.id, id, period))?.label ?? null;
  }

  private value(q: Extract<AnalystQuestion, { kind: 'value' }>): Observable<AnalystAnswer> {
    const option = this.option(q.indicator.key);
    const level = this.geography.entity(q.place.id)?.level;
    if (!option || !level) {
      return this.unknownIndicator();
    }
    const sources = this.catalog.sources(option.dataset.sourceIds);
    if (!option.dataset.geoLevels.includes(level)) {
      return of(this.notAtLevel(option, this.catalog.levelName(level), sources));
    }
    return this.periodValues(option, level, new Set([q.place.id]), q.year).pipe(
      map((loaded) =>
        'answered' in loaded
          ? loaded
          : valueAnswer({
              key: option.key,
              datasetId: option.dataset.id,
              indicator: option.indicator,
              period: loaded.period,
              format: this.format(option),
              sources,
              place: { id: q.place.id, name: q.place.label },
              value: loaded.index.value(option.indicator.id, q.place.id, loaded.period),
              flag: this.flagText(option, loaded.index, q.place.id, loaded.period),
            }),
      ),
    );
  }

  private compare(q: Extract<AnalystQuestion, { kind: 'compare' }>): Observable<AnalystAnswer> {
    const option = this.option(q.indicator.key);
    const [a, b] = q.places;
    const levelA = this.geography.entity(a.id)?.level;
    const levelB = this.geography.entity(b.id)?.level;
    if (!option || !levelA || !levelB) {
      return this.unknownIndicator();
    }
    const sources = this.catalog.sources(option.dataset.sourceIds);
    const missing = [levelA, levelB].find((l) => !option.dataset.geoLevels.includes(l));
    if (missing) {
      return of(this.notAtLevel(option, this.catalog.levelName(missing), sources));
    }
    const { dataset, indicator } = option;
    return this.observations.outline(dataset.id).pipe(
      take(1),
      switchMap((outline) => {
        // The periods both places' levels have; the latest of them (or of the year asked).
        const first = outline.periods(indicator.id, levelA, new Set([a.id]));
        const second = new Set(outline.periods(indicator.id, levelB, new Set([b.id])));
        const common = first.filter((p) => second.has(p));
        const period = pickPeriod(common, q.year, indicator);
        if (!period) {
          return of(noPeriod(indicator.name, q.year ?? '', common, sources));
        }
        return this.observations.years(dataset.id, [period]).pipe(
          map((index) => {
            const place = (p: { id: string; label: string }) => ({
              id: p.id,
              name: p.label,
              value: index.value(indicator.id, p.id, period),
              flag: this.flagText(option, index, p.id, period),
            });
            return compareAnswer({
              key: option.key,
              datasetId: dataset.id,
              indicator,
              period,
              format: this.format(option),
              sources,
              places: [place(a), place(b)],
              difference: isCategorical(indicator) ? null : this.format(option),
            });
          }),
        );
      }),
    );
  }
}
