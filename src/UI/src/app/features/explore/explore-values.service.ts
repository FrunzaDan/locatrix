import { computed, inject, Injectable, linkedSignal, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { CatalogStore } from '../../core/stores/catalog-store.service';
import { GeographyStore } from '../../core/stores/geography-store.service';
import { ObservationStore } from '../../shared/analytics/observation-store.service';
import { GeoLevel } from '../../interfaces/geography';
import { indicatorScale } from '../../shared/colour/color-scale';
import {
  splitCoverageGaps,
  withViewedSmallGroups,
  withCoverageGaps,
} from '../../shared/analytics/coverage-gaps';
import { formatValue } from '../../core/i18n/format';
import { traitFormat } from '../../shared/indicators/indicator-traits';
import { ObservationIndex } from '../../shared/analytics/observation-index';
import { PlayScale } from '../../shared/analytics/period-range';
import { valueOf } from '../../core/stores/resource-value';
import {
  joinNeeds,
  sameNeeds,
  ValueView,
  ViewContext,
  ViewedValues,
  viewNeeds,
  viewOptions,
  viewValues,
} from '../../shared/analytics/value-view';
import { nextValueView, parseValueView, ValueViewSource } from '../../shared/url/value-view-url';
import {
  periodPlay,
  PlaySubject,
  samePlaySubject,
} from '../../shared/ui/period-player/period-play';
import { ExploreQuery } from './explore-query.service';
import { ExploreSelection } from './explore-selection.service';

const NO_EXTRA: ReadonlyMap<string, ObservationIndex> = new Map();

/**
 * The main indicator's values on the page (wave 11): read only through the value view (`shared/analytics/value-view.ts`;
 * `values`, `from`, `pop` in the URL), as published or computed and marked; split into measurements and coverage
 * gaps, coloured by one scale, and offered to the period player.
 */
@Injectable()
export class ExploreValues {
  private readonly catalog = inject(CatalogStore);
  private readonly geography = inject(GeographyStore);
  private readonly observations = inject(ObservationStore);
  private readonly query = inject(ExploreQuery);
  private readonly selection = inject(ExploreSelection);

  /** What the value-view branches may look at, at a level. */
  private viewContextAt(level: GeoLevel | null): ViewContext | null {
    const option = this.selection.option();
    const period = this.selection.selectedPeriod();
    return option && level && period
      ? {
          subject: { dataset: option.dataset, indicator: option.indicator, level, period },
          periods: this.selection.periods(),
          datasets: this.catalog.datasets(),
        }
      : null;
  }
  private readonly viewContext = computed(() => this.viewContextAt(this.selection.mapLevel()));
  /** What the values control offers for the indicator shown. */
  readonly viewOptions = computed(() => viewOptions(this.viewContext()));
  /** The view the link names, as written (null when malformed). */
  private readonly askedView = computed(() => {
    const link = this.query.link;
    return parseValueView({ values: link.values(), from: link.from(), pop: link.pop() });
  });
  /**
   * The view shown (`nextValueView`): the one the link names (`values`, `from`, `pop`) while the view still follows it,
   * once offered (the options wait for the periods); else the one chosen before when still offered, else published.
   */
  readonly valueView = linkedSignal<ValueViewSource, ValueView>({
    source: () => ({ asked: this.askedView(), options: this.viewOptions() }),
    computation: nextValueView,
  });
  /** The other datasets the view needs, at the map level and the drill-down level (none for published values). */
  private readonly viewNeeds = computed(
    () => {
      const view = this.valueView();
      const map = this.viewContext();
      const fine = this.selection.hasUatData()
        ? this.viewContextAt(this.selection.fineLevel())
        : null;
      return joinNeeds(map ? viewNeeds(view, map) : [], fine ? viewNeeds(view, fine) : []);
    },
    { equal: sameNeeds },
  );
  /** The indexes the view needs, loaded with the main dataset (same loading state). */
  readonly viewExtra = rxResource({
    params: () => (this.viewNeeds().length > 0 ? this.viewNeeds() : undefined),
    stream: ({ params }) => this.observations.viewInputs(params),
  });

  /** The view's values at a level for some places; null while the main index or the view's inputs load. */
  viewedAt(level: GeoLevel | null, placeIds: ReadonlySet<string>): ViewedValues | null {
    const context = this.viewContextAt(level);
    const index = valueOf(this.selection.index);
    const view = this.valueView();
    if (!context || !index || index.datasetId !== context.subject.dataset.id) {
      return null;
    }
    if (view.kind !== 'published' && this.viewExtra.isLoading()) {
      return null;
    }
    return viewValues(view, {
      ...context.subject,
      countryCode: this.geography.countryCode,
      placeIds,
      index,
      extra: valueOf(this.viewExtra) ?? NO_EXTRA,
      context,
    });
  }
  /** The main indicator's values on the map, as the value view gives them. */
  readonly viewed = computed(() =>
    this.viewedAt(this.selection.mapLevel(), this.selection.placeIds()),
  );

  setValueView(view: ValueView): void {
    this.valueView.set(view);
  }

  /** The main indicator's values shown, as the value view gives them. */
  readonly shownValues = computed<ReadonlyMap<string, number>>(
    () => this.viewed()?.values() ?? new Map(),
  );
  readonly nationalValue = computed(() => this.viewed()?.countryValue);

  /** The values split into measurements and coverage gaps ("none mapped", ADR-0027). */
  readonly measured = computed(() =>
    withViewedSmallGroups(
      splitCoverageGaps(
        this.shownValues(),
        valueOf(this.selection.index),
        this.selection.option()?.dataset,
        this.selection.option()?.indicator.id,
        this.selection.selectedPeriod(),
      ),
      this.viewed(),
    ),
  );

  // ── Play through time (wave 11, agent H): the player's loader, and its one colour scale over the range played ──
  /**
   * Set by the period player while a play is under way (owner, question 3): every measured value of the range played
   * and one reference, so a colour means the same value in every frame. Null: the classes come from the values shown.
   */
  readonly scaleRange = signal<PlayScale | null>(null);
  /** A play runs (not paused): what only follows the period keeps what it has (`lx-people-bars`). */
  readonly playing = signal(false);
  private readonly scaleValues = computed(
    () => this.scaleRange()?.values ?? [...this.measured().measured.values()],
  );
  private readonly periodPlay = periodPlay();
  /** What the player plays: the indicator at the map level in the value view shown (not the period). */
  private readonly playSubject = computed<PlaySubject | null>(
    () => {
      const option = this.selection.option();
      const level = this.selection.mapLevel();
      return option && level
        ? {
            context: {
              subject: { dataset: option.dataset, indicator: option.indicator, level, period: '' },
              periods: this.selection.periods(),
              datasets: this.catalog.datasets(),
            },
            view: this.valueView(),
            placeIds: this.selection.placeIds(),
            countryCode: this.geography.countryCode,
            countryName: this.selection.countryName(),
          }
        : null;
    },
    { equal: samePlaySubject },
  );
  readonly playPrepare = computed(() => {
    const subject = this.playSubject();
    return subject ? this.periodPlay(subject) : null;
  });
  /** The period shown is still loading: the player waits before the next. */
  readonly playBusy = computed(
    () => this.selection.index.isLoading() || this.viewExtra.isLoading(),
  );

  /**
   * Green above / red below the reference (the national value of a rate, else the average of the places shown);
   * better/worse when the indicator has a direction (ADR-0015). Classes from measured values only, coverage gaps
   * drawn hatched (ADR-0027). The indicator's direction, and how the view's values pick their colour reference
   * (`ViewedValues.aggregation`).
   */
  readonly scaleIndicator = computed(() => {
    const indicator = this.selection.option()?.indicator;
    return indicator
      ? {
          direction: indicator.direction,
          aggregation: this.viewed()?.aggregation ?? indicator.aggregation,
          // Sensitive, categorical and money indicators (ADR-0048, ADR-0046): their colours, legend and notes.
          sensitivity: indicator.sensitivity,
          categories: indicator.categories,
          moneyBasis: indicator.moneyBasis,
          // A cited target (ADR-0057) is in the published unit: not for a computed view (change, per inhabitant).
          ...(indicator.reference && !this.viewed()?.computed
            ? { reference: indicator.reference }
            : {}),
        }
      : undefined;
  });
  readonly scale = computed(() =>
    withCoverageGaps(
      indicatorScale(
        this.scaleValues(),
        this.scaleIndicator(),
        this.scaleRange()?.reference ?? {
          value: this.nationalValue(),
          label: this.selection.countryName(),
        },
        this.selection.selectedPeriod(),
      ),
      this.measured(),
    ),
  );
  readonly unit = computed(
    () => this.viewed()?.unit ?? this.selection.option()?.indicator.unit ?? '',
  );
  readonly decimals = computed(
    () => this.viewed()?.decimals ?? this.selection.option()?.indicator.decimals ?? 0,
  );
  readonly formatFn = computed(() => {
    const unit = this.unit();
    const decimals = this.decimals();
    // A categorical value prints its label (ADR-0048).
    return traitFormat(this.selection.option()?.indicator, (v: number) =>
      formatValue(v, unit, decimals),
    );
  });
}
