import { computed, inject, Injectable, linkedSignal, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { CatalogStore } from '../../core/stores/catalog-store.service';
import { GeographyStore } from '../../core/stores/geography-store.service';
import { ObservationStore } from '../../shared/analytics/observation-store.service';
import { indicatorScale } from '../../shared/colour/color-scale';
import {
  splitCoverageGaps,
  withViewedSmallGroups,
  withCoverageGaps,
} from '../../shared/analytics/coverage-gaps';
import { sameYearsRequest, yearsRequest } from '../../shared/analytics/dataset-outline';
import { formatPeriod, formatValue } from '../../core/i18n/format';
import { defaultPeriod, kindLabel, withKindLabel } from '../../core/data/indicator-kind';
import { traitFormat } from '../../shared/indicators/indicator-traits';
import { ObservationIndex } from '../../shared/analytics/observation-index';
import { PlayScale } from '../../shared/analytics/period-range';
import { valueOf } from '../../core/stores/resource-value';
import { lowerFirst } from '../../core/i18n/text';
import {
  PUBLISHED,
  ValueView,
  ViewContext,
  viewNeeds,
  viewOptions,
  viewValues,
} from '../../shared/analytics/value-view';
import {
  nextValueView,
  parseValueView,
  ValueViewSource,
  valueViewQuery,
} from '../../shared/url/value-view-url';
import {
  periodPlay,
  PlaySubject,
  samePlaySubject,
} from '../../shared/ui/period-player/period-play';
import { GodsEyeBoundaries } from './gods-eye-boundaries.service';
import { GodsEyeLayerChoice } from './gods-eye-layer-choice.service';
import { GodsEyeLevels } from './gods-eye-levels.service';
import { GodsEyeLink } from './gods-eye-link.service';
import { LinkSource, LinkValues } from './map-url-state';
import { choosePeriod, LayerPeriods, PeriodChoice } from './period-choice';

type PeriodSource = LinkSource<{ readonly period: string | undefined }, LayerPeriods>;

const NO_EXTRA: ReadonlyMap<string, ObservationIndex> = new Map();

/**
 * The fill layer's values on God's Eye: its periods (`period=`), the value view (wave 11: `values=`, `from=`, `pop=`),
 * the values shown at the level filled, their colour scale and legend, and the period player's loader and its one
 * colour scale over the range played.
 */
@Injectable()
export class GodsEyeValues {
  private readonly catalog = inject(CatalogStore);
  private readonly geography = inject(GeographyStore);
  private readonly observations = inject(ObservationStore);
  private readonly link = inject(GodsEyeLink);
  private readonly levels = inject(GodsEyeLevels);
  private readonly choice = inject(GodsEyeLayerChoice);
  private readonly boundaries = inject(GodsEyeBoundaries);

  /** Which periods the layer has per level (`GodsEyeLayerChoice`). */
  readonly outline = this.choice.outline;

  /** The layer's observations: only the shown year of a dataset published per year (ADR-0009 amendment). */
  readonly indexRequest = computed(
    () =>
      yearsRequest(valueOf(this.outline), this.choice.option()?.dataset.id, [
        this.selectedPeriod(),
      ]),
    { equal: sameYearsRequest },
  );
  readonly index = rxResource({
    params: () => this.indexRequest(),
    stream: ({ params }) => this.observations.request(params),
  });

  readonly periods = computed(() => {
    const outline = valueOf(this.outline);
    const option = this.choice.option();
    const level = this.boundaries.fillLevel();
    if (!outline || !option || !level || outline.datasetId !== option.dataset.id) {
      return [];
    }
    return outline
      .periods(option.indicator.id, level, this.boundaries.fillPlaceIds())
      .slice()
      .reverse();
  });
  readonly periodOptions = computed(() =>
    this.periods().map((p) => ({ label: formatPeriod(p), value: p })),
  );

  /** What was asked for beside what is shown: a level without that period gives another one (`choosePeriod`). */
  private periodChoice: PeriodChoice | null = null;
  /**
   * The URL's period if the layer has it, else the previous choice if still valid, else the latest. The echo of the
   * page's own write, another layer and another level keep the period chosen since, if the layer has it there.
   */
  readonly selectedPeriod = linkedSignal<PeriodSource, string | undefined>({
    source: () => ({
      link: { period: this.link.query.period() },
      deps: { layer: this.choice.layerKey(), periods: this.periods() },
    }),
    computation: ({ link, deps }, previous) => {
      const before = previous?.source.link;
      const fromOutside =
        !before || (before.period !== link.period && !this.link.writes.isEcho(before, link));
      this.periodChoice = choosePeriod(
        deps,
        { period: link.period, fromOutside },
        { choice: this.periodChoice, shown: previous?.value },
        this.firstPeriod(deps.periods),
      );
      return this.periodChoice.shown;
    },
  });

  /** The latest period, or a modelled indicator's default period: the one containing this year (ADR-0041). */
  firstPeriod(periods: readonly string[]): string | undefined {
    return defaultPeriod(periods, this.choice.option()?.indicator, periods[0]);
  }

  // ── The value view (wave 11): which values of the layer the map, legend, table and downloads show ──
  /** What the value-view branches may look at, at the filled level. */
  private readonly viewContext = computed<ViewContext | null>(() => {
    const option = this.choice.option();
    const level = this.boundaries.fillLevel();
    const period = this.selectedPeriod();
    return option && level && period
      ? {
          subject: { dataset: option.dataset, indicator: option.indicator, level, period },
          periods: this.periods(),
          datasets: this.catalog.datasets(),
        }
      : null;
  });
  /** What the values control offers for the layer. */
  readonly viewOptions = computed(() => viewOptions(this.viewContext()));
  /** The view the link names, as written (null when malformed). */
  private readonly askedView = computed(() =>
    parseValueView({
      values: this.link.query.values(),
      from: this.link.query.from(),
      pop: this.link.query.pop(),
    }),
  );
  /**
   * The view chosen (`nextValueView`): the one the link names while the view still follows it, once offered (the
   * options wait for the periods); else the one chosen before when still offered, else the published values.
   */
  readonly valueView = linkedSignal<
    { readonly link: LinkValues; readonly view: ValueViewSource },
    ValueView
  >({
    source: () => ({
      link: {
        values: this.link.query.values(),
        from: this.link.query.from(),
        pop: this.link.query.pop(),
      },
      view: { asked: this.askedView(), options: this.viewOptions() },
    }),
    computation: (now, previous) => {
      const before = previous && { source: previous.source.view, value: previous.value };
      // The echo of the page's own write: as if the link had not changed, so the view chosen since is kept.
      return previous && this.link.writes.isEcho(previous.source.link, now.link)
        ? nextValueView({ asked: previous.source.view.asked, options: now.view.options }, before)
        : nextValueView(now.view, before);
    },
  });
  /** Why the control is disabled: a bivariate map compares the values as published. */
  readonly viewDisabled = computed(() =>
    this.choice.compareOption()
      ? $localize`:Under the values select while a second indicator is compared@@values.godsEye.bivariate:A map of two indicators shows the values as published.`
      : null,
  );
  /** The view shown: the chosen one, or the published values on a bivariate map. */
  readonly shownView = computed(() => (this.choice.compareOption() ? PUBLISHED : this.valueView()));
  private readonly viewNeeds = computed(() => {
    const context = this.viewContext();
    return context ? viewNeeds(this.shownView(), context) : [];
  });
  /** The indexes the view needs, loaded with the layer (same loading state). */
  readonly viewExtra = rxResource({
    params: () => (this.viewNeeds().length > 0 ? this.viewNeeds() : undefined),
    stream: ({ params }) => this.observations.viewInputs(params),
  });
  /** The layer's values in the view shown; null while the layer or the view's inputs load. */
  readonly viewed = computed(() => {
    const context = this.viewContext();
    const index = valueOf(this.index);
    const view = this.shownView();
    if (!context || !index || index.datasetId !== context.subject.dataset.id) {
      return null;
    }
    if (view.kind !== 'published' && this.viewExtra.isLoading()) {
      return null;
    }
    return viewValues(view, {
      ...context.subject,
      countryCode: this.geography.countryCode,
      placeIds: this.boundaries.fillPlaceIds(),
      index,
      extra: valueOf(this.viewExtra) ?? NO_EXTRA,
      context,
    });
  });

  /** The main indicator's values shown, as the value view gives them. */
  readonly shownValues = computed<ReadonlyMap<string, number>>(
    () => this.viewed()?.values() ?? new Map(),
  );
  /** The national value of the mapped indicator and period: the reference of better/worse colours (ADR-0015). */
  private readonly nationalValue = computed(() => this.viewed()?.countryValue);
  /** The layer's values split into measurements and coverage gaps ("none mapped", ADR-0027). */
  readonly measured = computed(() =>
    withViewedSmallGroups(
      splitCoverageGaps(
        this.shownValues(),
        valueOf(this.index),
        this.choice.option()?.dataset,
        this.choice.option()?.indicator.id,
        this.selectedPeriod(),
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
  private readonly scaleValues = computed(
    () => this.scaleRange()?.values ?? [...this.measured().measured.values()],
  );
  private readonly periodPlay = periodPlay();
  /** What the player plays: the layer at the filled level in the value view shown (not the period). */
  private readonly playSubject = computed<PlaySubject | null>(
    () => {
      const option = this.choice.option();
      const level = this.boundaries.fillLevel();
      return option && level
        ? {
            context: {
              subject: { dataset: option.dataset, indicator: option.indicator, level, period: '' },
              periods: this.periods(),
              datasets: this.catalog.datasets(),
            },
            view: this.shownView(),
            placeIds: this.boundaries.fillPlaceIds(),
            countryCode: this.geography.countryCode,
            countryName: this.levels.countryName(),
          }
        : null;
    },
    { equal: samePlaySubject },
  );
  readonly playPrepare = computed(() => {
    const subject = this.playSubject();
    return subject ? this.periodPlay(subject) : null;
  });
  /** The layer's period is still loading: the player waits before the next. */
  readonly playBusy = computed(() => this.index.isLoading() || this.viewExtra.isLoading());
  /** Under the player while it holds the level and the zoom asks for another one: why the map did not switch. */
  readonly levelHeldNote = computed<string | null>(() => {
    const held = this.boundaries.heldLevel();
    const zoomed = this.boundaries.zoomFillLevel();
    return held && zoomed && zoomed !== held
      ? $localize`:Under the period player of God's Eye while a play holds the level the zoom would change (lower-case level names)@@time.godsEye.levelHeld:The map stays by ${this.levels.levelNoun(held)}:held: while it plays; pause or stop to see it by ${this.levels.levelNoun(zoomed)}:zoomed:.`
      : null;
  });
  /** A map of two indicators colours thirds of both, which a play cannot hold still: steps only. */
  readonly playDisabled = computed(() =>
    this.choice.compareOption()
      ? $localize`:Under the period player while a second indicator is compared@@time.godsEye.bivariate:A map of two indicators cannot be played; step through the periods.`
      : null,
  );

  // ── Colours and formats ──
  /** Classes from measured values only; coverage gaps are drawn hatched with their own legend entry (ADR-0027). */
  /** The indicator's direction, and how the view's values pick their colour reference (`ViewedValues.aggregation`). */
  readonly scaleIndicator = computed(() => {
    const indicator = this.choice.option()?.indicator;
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
          label: this.geography.country()?.name ?? this.geography.countryCode,
        },
        this.selectedPeriod(),
      ),
      this.measured(),
    ),
  );
  readonly unit = computed(() => this.viewed()?.unit ?? this.choice.option()?.indicator.unit ?? '');
  readonly decimals = computed(
    () => this.viewed()?.decimals ?? this.choice.option()?.indicator.decimals ?? 0,
  );
  readonly formatFn = computed(() => {
    const unit = this.unit();
    const decimals = this.decimals();
    // A categorical value prints its label (ADR-0048).
    return traitFormat(this.choice.option()?.indicator, (v: number) =>
      formatValue(v, unit, decimals),
    );
  });
  /** The flag on a place's value of the layer, in words, for the hover tooltip (ADR-0009 amendment). */
  readonly flagOf = computed(() => {
    const viewed = this.viewed();
    // A computed value's inputs come first ("computed from … in 2020 and … in 2024"), then its flag (ADR-0030).
    return (id: string) =>
      [viewed?.describe?.(id), viewed?.flag(id)?.label].filter((t) => !!t).join('; ') || null;
  });

  // ── Words ──
  /** What the map is, for screen readers. */
  readonly mapAriaLabel = computed(() => {
    const o = this.choice.option();
    return o
      ? $localize`:Accessible name of the map with an indicator (lower-case level name)@@godsEye.map.label:Map of ${o.indicator.name}:indicator: by ${this.levels.levelNoun(this.boundaries.fillLevel())}:level:`
      : $localize`:Accessible name of the map without an indicator@@godsEye.map.labelCountry:Map of ${this.levels.countryName()}:country:`;
  });
  /** "Modelled (RCP4.5)" under each value in the map's tooltip; null for an observed indicator (ADR-0041). */
  readonly kindNote = computed(() => kindLabel(this.choice.option()?.indicator));
  readonly legendTitle = computed(() => {
    const o = this.choice.option();
    const label = this.viewed()?.label;
    const title = o
      ? $localize`:Title of the map legend and of the table, e.g. "Population, 2024, by county"@@godsEye.legend.title:${o.indicator.name}:indicator:, ${formatPeriod(this.selectedPeriod())}:period:, by ${lowerFirst(this.boundaries.fillLevelName())}:level:`
      : '';
    const fixed = this.scaleRange()?.label;
    return withKindLabel(
      [title, ...(o && label ? [label] : []), ...(o && fixed ? [fixed] : [])].join(', '),
      o?.indicator,
    );
  });
  /** The table's file name: the indicator, the period and a computed view's kind. */
  readonly tableExportName = computed(() => {
    const view = this.shownView();
    // Values that could not be computed are the published ones.
    const published = view.kind === 'published' || !!this.viewed()?.unavailable;
    const suffix = published ? '' : `-${valueViewQuery(view).values}`;
    return `${this.choice.option()?.indicator.id ?? 'places'}-${this.selectedPeriod() ?? ''}${suffix}`;
  });
}
