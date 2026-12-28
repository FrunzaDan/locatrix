import { computed, inject, Injectable, linkedSignal, Signal } from '@angular/core';
import { CatalogStore } from '../../core/stores/catalog-store.service';
import { ContentStore } from '../../core/stores/content-store.service';
import { GeographyStore } from '../../core/stores/geography-store.service';
import { themedColor } from '../../core/theme/palette';
import { COLOR_THEME } from '../../core/theme/theme.service';
import { ExploreExport } from './explore-export.service';
import { ExplorePlacePanel } from './explore-place-panel.service';
import { ExploreRankings } from './explore-rankings.service';
import { ExploreSelection } from './explore-selection.service';
import { ExploreValues } from './explore-values.service';
import { ExploreWords } from './explore-words.service';
import { ExploreSwipe } from './swipe/explore-swipe.service';

/**
 * What stands beside and under the map: the selected place's panel, "Top and bottom" and the two tables, each with
 * everything it prints. While the next period of the same indicator loads they stay as they were, with their own period,
 * instead of turning empty and coming back on page 1.
 */
@Injectable()
export class ExploreShown {
  private readonly catalog = inject(CatalogStore);
  private readonly content = inject(ContentStore);
  private readonly geography = inject(GeographyStore);
  private readonly theme = inject(COLOR_THEME);
  private readonly selection = inject(ExploreSelection);
  private readonly values = inject(ExploreValues);
  private readonly words = inject(ExploreWords);
  private readonly rankings = inject(ExploreRankings);
  private readonly placePanel = inject(ExplorePlacePanel);
  private readonly exports = inject(ExploreExport);
  private readonly swipe = inject(ExploreSwipe);

  /** Whether the values shown next are still on their way (not once something has failed: the map then says so). */
  readonly loading = computed(
    () =>
      (!this.catalog.catalog() && !this.catalog.resource.error()) ||
      (!this.selection.option() && !this.content.settled()) ||
      this.geography.resource.isLoading() ||
      this.selection.outline.isLoading() ||
      this.values.playBusy(),
  );
  private readonly subject = computed(
    () => `${this.selection.indicatorKey()}|${this.selection.mapLevel()}`,
  );
  private readonly place = computed(() => `${this.subject()}|${this.selection.selectedId()}`);

  /** The ranking table of the places on the map. */
  readonly ranking = this.held(this.subject, () => {
    const viewed = this.values.viewed();
    return {
      rows: this.rankings.rankingRows(),
      rankOrder: this.words.rankOrder(),
      unit: this.values.unit(),
      decimals: this.values.decimals(),
      valueNote: this.words.tableNote(viewed?.label),
      inputColumns: viewed?.csvColumns ?? [],
      // The map's own, also while two periods share one scale: the table says what the colours say.
      reference: this.swipe.mapScale().reference,
      details: this.rankings.details(),
      exportName: this.exports.exportName(),
      exportContext: this.exports.exportContext(),
      exportNotes: this.exports.exportNotes(),
    };
  });
  /** The table of the fine places inside the selected one. */
  readonly drill = this.held(this.place, () => {
    const view = this.rankings.uatView();
    return {
      rows: this.rankings.uatRows(),
      rankOrder: this.words.rankOrder(),
      unit: view?.unit ?? this.values.unit(),
      decimals: view?.decimals ?? this.values.decimals(),
      valueNote: this.words.tableNote(view?.label),
      inputColumns: view?.csvColumns ?? [],
      reference: this.rankings.uatReference(),
      details: this.rankings.uatDetails(),
      notice: this.rankings.uatNotice(),
      exportName: this.exports.exportName(),
      exportContext: this.exports.exportContext(),
      exportNotes: this.exports.municipalityNotes(),
    };
  });
  /** The highest and lowest places, in the map's colours. */
  readonly topBottom = this.held(this.subject, () => {
    const scale = this.swipe.mapScale();
    const theme = this.theme();
    return {
      rows: this.rankings.rankingRows(),
      period: this.selection.selectedPeriod() ?? null,
      moves: this.rankings.rankMoves(),
      rankOrder: this.words.rankOrder(),
      format: this.values.formatFn(),
      color: (value: number) => themedColor(scale.colorFor(value), theme),
    };
  });
  /** The selected place's panel; its `detail` is null when no place is selected. */
  readonly panel = this.held(this.place, () => ({
    detail: this.placePanel.selectedDetail(),
    indicatorName: this.words.valueName(),
    measuredCount: this.values.measured().measured.size,
    unit: this.values.unit(),
    decimals: this.values.decimals(),
    period: this.selection.selectedPeriod(),
    rankOrder: this.words.rankOrder(),
    distribution: this.placePanel.selectedDistribution(),
    bandRank: this.placePanel.bandRank(),
  }));

  /** `now`, or what it was before while the next values of the same `subject` load. */
  private held<T>(subject: Signal<string>, now: () => T): Signal<T> {
    return linkedSignal<
      { readonly subject: string; readonly loading: boolean; readonly now: T },
      T
    >({
      source: () => ({ subject: subject(), loading: this.loading(), now: now() }),
      computation: (next, before) =>
        next.loading && before?.source.subject === next.subject ? before.value : next.now,
    });
  }
}
