import { computed, inject, Injectable } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { catchError, forkJoin, map, of } from 'rxjs';
import { CatalogStore } from '../../core/stores/catalog-store.service';
import { GeographyStore } from '../../core/stores/geography-store.service';
import { ObservationStore } from '../../shared/analytics/observation-store.service';
import { PlaceStore } from '../../core/stores/place-store.service';
import {
  citedNationalText,
  comparisonWithValue,
  referenceVerdictClass,
  verdictIcon,
  verdictOf,
  unrankedIds,
} from '../../shared/colour/color-scale';
import { bandRankWords } from '../../shared/analytics/distribution';
import { flaggedSeries } from '../../shared/analytics/flags';
import { isCategorical, rankDirection } from '../../shared/indicators/indicator-traits';
import { CATEGORICAL, CHART_INK } from '../../core/theme/palette';
import { placeFilesSeries } from '../../shared/analytics/place-file-profile';
import { valueOf } from '../../core/stores/resource-value';
import { LineSeries } from '../../shared/charts/line-chart/line-chart.component';
import { EntityDetail, EntityDistribution } from './entity-panel/entity-panel.component';
import { ExploreRankings } from './explore-rankings.service';
import { ExploreSelection } from './explore-selection.service';
import { ExploreValues } from './explore-values.service';
import { ExploreWords } from './explore-words.service';
import { ExploreSwipe } from './swipe/explore-swipe.service';
import { rankedValues } from '../../shared/analytics/coverage-gaps';

/**
 * The side panel of the selected place: its value, rank, comparison with the reference, trend, distribution among the
 * places shown, and its rank among places of a similar size.
 */
@Injectable()
export class ExplorePlacePanel {
  private readonly catalog = inject(CatalogStore);
  private readonly geography = inject(GeographyStore);
  private readonly observations = inject(ObservationStore);
  private readonly placeStore = inject(PlaceStore);
  private readonly selection = inject(ExploreSelection);
  private readonly values = inject(ExploreValues);
  private readonly words = inject(ExploreWords);
  private readonly rankings = inject(ExploreRankings);
  private readonly swipe = inject(ExploreSwipe);

  /**
   * The selected place's file and the country's (ADR-0037), for the trend of a dataset published per year: two small
   * files instead of every year. Null when either has none (or fails); every year is then read as before.
   */
  private readonly seriesFiles = rxResource({
    params: () => {
      const entity = this.geography.entity(this.selection.selectedId());
      const country = this.geography.country();
      return entity && country && valueOf(this.selection.outline)?.perYear
        ? { entity, country }
        : undefined;
    },
    stream: ({ params }) =>
      forkJoin([
        this.placeStore.place(params.entity.level, params.entity.id),
        this.placeStore.place(params.country.level, params.country.id),
      ]).pipe(
        map(([place, country]) =>
          place && country
            ? new Map([
                [place.id, place],
                [country.id, country],
              ])
            : null,
        ),
        catchError(() => of(null)),
      ),
  });
  /** The selected place's and the country's series from their files; null when every year is read instead. */
  private readonly fileSeries = computed(() => {
    const files = valueOf(this.seriesFiles);
    const option = this.selection.option();
    const id = this.selection.selectedId();
    return files && option && id
      ? placeFilesSeries(
          files,
          [id, this.geography.countryCode],
          option.dataset,
          option.indicator.id,
        )
      : null;
  });
  /** Every year of a dataset published per year, loaded for the selected place's time series without its file. */
  private readonly seriesIndex = rxResource({
    params: () =>
      this.selection.selectedId() &&
      valueOf(this.selection.outline)?.perYear &&
      !this.seriesFiles.isLoading() &&
      !this.fileSeries()
        ? this.selection.option()?.dataset.id
        : undefined,
    stream: ({ params }) => this.observations.index(params),
  });

  /** The source's flag on a place's mapped value, in words (map tooltip); null when it has none. */
  readonly flagOf = computed(() => {
    const viewed = this.values.viewed();
    // A computed value's inputs come first ("computed from … in 2020 and … in 2024"), then its flag (ADR-0030).
    return (id: string) =>
      [viewed?.describe?.(id), viewed?.flag(id)?.label].filter((t) => !!t).join('; ') || null;
  });
  /** The flag of the national value shown in the side panel. */
  readonly nationalFlag = computed(
    () => this.values.viewed()?.flag(this.geography.countryCode) ?? null,
  );

  readonly selectedDetail = computed<EntityDetail | null>(() => {
    const id = this.selection.selectedId();
    const entity = this.geography.entity(id);
    const index = valueOf(this.selection.index);
    const option = this.selection.option();
    if (!entity || !index || !option || index.datasetId !== option.dataset.id) {
      return null;
    }
    // A dataset published per year has only the shown year in `index`: the time series reads the place files, else
    // every year, and is drawn once they have loaded.
    const all = valueOf(this.selection.outline)?.perYear ? valueOf(this.seriesIndex) : index;
    const fromFiles = this.fileSeries();
    const seriesOf = (id: string) =>
      fromFiles
        ? (fromFiles.get(id) ?? [])
        : all?.datasetId === option.dataset.id
          ? flaggedSeries(all, option.dataset, option.indicator.id, id)
          : [];
    // The model band around the line (ADR-0041 amendment), from the same dataset's bound indicators.
    const band = option.indicator.band;
    const bound = (indicatorId: string) =>
      all?.datasetId === option.dataset.id
        ? flaggedSeries(all, option.dataset, indicatorId, entity.id)
        : [];
    const low = band ? bound(band.low) : [];
    const high = band ? bound(band.high) : [];
    const series: LineSeries[] = [
      {
        id: entity.id,
        name: entity.name,
        color: CATEGORICAL[0],
        points: seriesOf(entity.id),
        ...(band && low.length > 0 && high.length > 0
          ? { band: { label: band.label, low, high } }
          : {}),
      },
    ];
    // For non-additive measures (rates, per-capita) the national value is a meaningful reference line.
    const country = this.geography.country();
    const national = seriesOf(this.geography.countryCode);
    if (option.indicator.aggregation === 'none' && national.length > 0 && country) {
      series.push({
        id: country.id,
        name: country.name,
        color: CHART_INK.secondary,
        points: national,
      });
    }
    const row = this.rankings.rankingRows().find((r) => r.id === entity.id);
    const viewed = this.values.viewed();
    const value = this.values.shownValues().get(entity.id);
    const reference = this.swipe.mapScale().reference;
    // No verdict in words on a coverage gap or a small group (ADR-0103).
    const judged = !unrankedIds(this.swipe.mapScale())?.has(entity.id);
    const verdict =
      reference && value !== undefined && entity.id !== country?.id && judged
        ? verdictOf(value, reference.value, reference.direction)
        : undefined;
    const formatFn = this.values.formatFn();
    return {
      id: entity.id,
      name: entity.name,
      levelLabel: this.selection.levelName(entity.level),
      context:
        entity.level === this.selection.fineLevel()
          ? this.rankings.placeDetail(entity.id)
          : undefined,
      value,
      comparison:
        reference && verdict
          ? {
              verdict,
              icon: verdictIcon(verdict, reference.sense),
              tone: referenceVerdictClass(verdict, reference),
              text: comparisonWithValue(verdict, reference, formatFn),
              // A cited target (ADR-0057): its act linked, the country's value kept in words.
              ...(reference.cited
                ? {
                    citation: { text: reference.cited.citation, url: reference.cited.url },
                    national: citedNationalText(reference, formatFn),
                  }
                : {}),
            }
          : undefined,
      rank: row?.rank ?? undefined,
      of: rankedValues(this.values.measured()).size,
      flag:
        this.selection.selectedPeriod() !== undefined ? (viewed?.flag(entity.id) ?? null) : null,
      inputs: viewed?.describe?.(entity.id) ?? null,
      series,
      seriesResolution: option.dataset.temporalResolution,
      seriesPeriods: option.dataset.periods,
      // The trend shows published values, in the indicator's unit, under a computed value (ADR-0030).
      ...(viewed?.computed
        ? { seriesUnit: { unit: option.indicator.unit, decimals: option.indicator.decimals } }
        : {}),
    };
  });

  /** Where the selected place's value sits among the places shown (roadmap D3); null without a ranked value. */
  readonly selectedDistribution = computed<EntityDistribution | null>(() => {
    const id = this.selection.selectedId();
    const option = this.selection.option();
    const ranked = rankedValues(this.values.measured());
    // Category codes have no distribution (ADR-0048).
    return id && option && ranked.has(id) && ranked.size >= 2 && !isCategorical(option.indicator)
      ? {
          values: this.values.shownValues(),
          scale: this.swipe.mapScale(),
          direction: rankDirection(this.values.scaleIndicator()),
          places: this.words.placesNoun(),
          format: this.values.formatFn(),
        }
      : null;
  });

  /** The selected place's level and id, for its place file (ADR-0037). */
  private readonly selectedPlace = computed(
    () => {
      const entity = this.geography.entity(this.selection.selectedId());
      return entity ? { level: entity.level, id: entity.id } : undefined;
    },
    { equal: (a, b) => a?.id === b?.id && a?.level === b?.level },
  );
  /** The selected place's file; null when the catalog lists none for its level (older catalogs). */
  private readonly placeFile = rxResource({
    params: () => this.selectedPlace(),
    stream: ({ params }) => this.placeStore.place(params.level, params.id),
  });
  /**
   * "4th highest of 636 UATs with 1,512–2,480 inhabitants (2026)": the rank among places of a similar size, from the
   * place file, for the indicator and period shown (the file ranks the latest period only).
   */
  readonly bandRank = computed(() => {
    if (this.placeFile.error()) {
      return $localize`:Shown in the selected place's panel when its file with the rank among places of a similar size failed to load@@position.explore.bandFailed:The rank among places of a similar size could not be loaded.`;
    }
    const file = valueOf(this.placeFile);
    const option = this.selection.option();
    if (!file || !option || file.id !== this.selection.selectedId()) {
      return null;
    }
    const latest = file.datasets
      .find((d) => d.id === option.dataset.id)
      ?.indicators.find((i) => i.id === option.indicator.id)?.latest;
    // The file ranks published values: no band rank beside a computed value (ADR-0030).
    return latest &&
      latest.period === this.selection.selectedPeriod() &&
      latest.bandOf &&
      !this.values.viewed()?.computed
      ? bandRankWords(
          latest,
          file.peers.band,
          rankDirection(option.indicator),
          this.catalog.levelCount(file.level, latest.bandOf),
        )
      : null;
  });
}
