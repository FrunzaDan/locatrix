import { computed, inject, Injectable, linkedSignal } from '@angular/core';
import { GeographyStore } from '../../core/stores/geography-store.service';
import {
  rankedValues,
  splitCoverageGaps,
  withViewedSmallGroups,
} from '../../shared/analytics/coverage-gaps';
import { rankMap, rankValues } from '../../shared/analytics/insights';
import { indicatorReference } from '../../shared/colour/color-scale';
import { isRanked, rankDirection } from '../../shared/indicators/indicator-traits';
import { valueOf } from '../../core/stores/resource-value';
import {
  GeoValueDetails,
  GeoValueRow,
} from '../../shared/ui/geo-value-table/geo-value-table.component';
import { breaksWithin } from './explore-breaks';
import { ExploreSelection } from './explore-selection.service';
import { ExploreValues } from './explore-values.service';
import { nextSince, RankMoves, RankSince, RankSnapshot, ranksOf } from './top-bottom/top-bottom';

/** The rows of the two tables under the map: the places at the map level, and the fine places of the selected one. */
@Injectable()
export class ExploreRankings {
  private readonly geography = inject(GeographyStore);
  private readonly selection = inject(ExploreSelection);
  private readonly values = inject(ExploreValues);

  readonly rankingRows = computed<GeoValueRow[]>(() => {
    const viewed = this.values.viewed();
    const option = this.selection.option();
    if (!viewed || !option || !this.selection.selectedPeriod()) {
      return [];
    }
    // Coverage gaps (ADR-0027) and small groups (ADR-0103) get no rank; sensitive and categorical values none at all (ADR-0048).
    const rankById = isRanked(option.indicator)
      ? rankMap(
          rankValues(
            rankedValues(this.values.measured()),
            rankDirection(this.values.scaleIndicator()),
          ),
        )
      : new Map<string, number>();
    const fine = this.selection.isFine();
    return this.selection.places().map((c) => ({
      id: c.id,
      name: c.name,
      detail: fine ? this.placeDetail(c.id) : undefined,
      value: this.values.shownValues().get(c.id) ?? null,
      rank: rankById.get(c.id) ?? null,
      flag: viewed.flag(c.id),
    }));
  });

  // ── Top and bottom: how many ranks a place moved since the period shown before (idea 7) ──
  /** What is ranked (indicator, level, value view) and when: moves are only counted while the first stays. */
  private readonly snapshot = computed<RankSnapshot>(() => ({
    key: [
      this.selection.indicatorKey(),
      this.selection.mapLevel(),
      this.values.viewed()?.label ?? '',
    ].join('|'),
    period: this.selection.selectedPeriod() ?? null,
    ranks: ranksOf(this.rankingRows()),
  }));
  private readonly since = linkedSignal<RankSnapshot, RankSince | null>({
    source: this.snapshot,
    computation: (now, before) => nextSince(now, before?.source, before?.value ?? null),
  });
  private readonly sinceBreaks = breaksWithin(
    computed(() => {
      const from = this.since()?.period;
      const to = this.selection.selectedPeriod();
      return from && to ? { from, to } : null;
    }),
  );
  /** The ranks to count moves from, with the breaks in the series since; null while those are not known. */
  readonly rankMoves = computed<RankMoves | null>(() => {
    const since = this.since();
    const breaks = this.sinceBreaks();
    return since && breaks ? { ...since, breaks } : null;
  });

  /** What the tables' "Details" buttons open (ADR-0084): only published values, never a value view's. */
  readonly details = computed<GeoValueDetails | null>(() => {
    const option = this.selection.option();
    const period = this.selection.selectedPeriod();
    return option && period && this.values.viewed()?.computed === false
      ? { datasetId: option.dataset.id, indicatorId: option.indicator.id, period }
      : null;
  });
  readonly uatDetails = computed<GeoValueDetails | null>(() =>
    this.uatView()?.computed === false ? this.details() : null,
  );

  /** The fine places inside the selected county and their values in the view shown (the drill-down table). */
  readonly uatViewed = computed(() => {
    const countyId = this.selection.selectedId();
    const fine = this.selection.fineLevel();
    if (!countyId || !this.selection.hasUatData() || !fine) {
      return null;
    }
    const uats = this.geography.children(countyId).filter((e) => e.level === fine);
    const viewed = this.values.viewedAt(fine, new Set(uats.map((u) => u.id)));
    return viewed ? { uats, viewed } : null;
  });
  readonly uatRows = computed<GeoValueRow[]>(() => {
    const drill = this.uatViewed();
    const option = this.selection.option();
    if (!drill || !option) {
      return [];
    }
    const { uats, viewed } = drill;
    // Coverage gaps (ADR-0027) and small groups (ADR-0103) get no rank, as in the main table: in a change also a place
    // that was a small group only at its start.
    const split = withViewedSmallGroups(
      splitCoverageGaps(
        viewed.values(),
        valueOf(this.selection.index),
        option.dataset,
        option.indicator.id,
        this.selection.selectedPeriod(),
      ),
      viewed,
    );
    const rankById = isRanked(option.indicator)
      ? rankMap(rankValues(rankedValues(split), rankDirection(this.values.scaleIndicator())))
      : new Map<string, number>();
    return uats.map((u) => ({
      id: u.id,
      name: u.name,
      detail: this.placeDetail(u.id, false),
      value: viewed.value(u.id) ?? null,
      rank: rankById.get(u.id) ?? null,
      flag: viewed.flag(u.id),
    }));
  });
  /** The drill-down table's computed label and input columns (wave 11). */
  readonly uatView = computed(() => this.uatViewed()?.viewed ?? null);
  /** The values of every fine place of the country, in the view shown (not only the selected county's). */
  private readonly fineViewed = computed(() => {
    const fine = this.selection.fineLevel();
    return this.uatViewed() && fine
      ? this.values.viewedAt(fine, new Set(this.geography.atLevel(fine).map((e) => e.id)))
      : null;
  });
  /**
   * What the drill-down table compares with: what the map of its own level would. A rate has the national value (or the
   * cited target); a total the average of the fine places, never the map's average of the coarse ones, which every
   * municipality is far below.
   */
  readonly uatReference = computed(() => {
    const viewed = this.fineViewed();
    const option = this.selection.option();
    const indicator = this.values.scaleIndicator();
    if (!viewed || !option || !indicator) {
      return undefined;
    }
    const period = this.selection.selectedPeriod();
    const { measured } = splitCoverageGaps(
      viewed.values(),
      valueOf(this.selection.index),
      option.dataset,
      option.indicator.id,
      period,
    );
    return indicatorReference(
      [...measured.values()],
      { ...indicator, aggregation: viewed.aggregation ?? option.indicator.aggregation },
      this.values.scaleRange()?.reference ?? {
        value: viewed.countryValue,
        label: this.selection.countryName(),
      },
      period,
    );
  });
  /**
   * Why the drill-down table shows other values than asked, or divides by another population than the map (ADR-0057):
   * the view's reason, else its notice; null for the published values.
   */
  readonly uatNotice = computed(() => {
    const view = this.uatView();
    return view && this.values.valueView().kind !== 'published'
      ? (view.unavailable ?? view.broken?.text ?? view.notice ?? null)
      : null;
  });

  /** "Comună · rural · Cluj" for a municipality (its county when asked). */
  placeDetail(id: string, withParent = true): string {
    const e = this.geography.entity(id);
    if (!e) {
      return '';
    }
    const parent = withParent ? this.geography.entity(e.parentId)?.name : undefined;
    const area =
      e.urban === undefined
        ? undefined
        : e.urban
          ? $localize`:A municipality that is a town (urban), in its type column@@places.explore.urban:urban`
          : $localize`:A municipality that is a commune (rural), in its type column@@places.explore.rural:rural`;
    return [e.kind, area, parent].filter(Boolean).join(' · ');
  }
}
