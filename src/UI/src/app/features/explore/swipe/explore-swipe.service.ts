import { computed, inject, Injectable, linkedSignal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { CatalogStore } from '../../../core/stores/catalog-store.service';
import { GeographyStore } from '../../../core/stores/geography-store.service';
import { ObservationStore } from '../../../shared/analytics/observation-store.service';
import { ObservationIndex } from '../../../shared/analytics/observation-index';
import {
  IndicatorOption,
  indicatorKey,
  parseIndicatorKey,
  SourceInfo,
} from '../../../interfaces/catalog';
import { formatPeriod, formatValue } from '../../../core/i18n/format';
import { withKindLabel } from '../../../core/data/indicator-kind';
import { valueOf } from '../../../core/stores/resource-value';
import { ColorScale, indicatorScale } from '../../../shared/colour/color-scale';
import {
  splitCoverageGaps,
  withCoverageGaps,
  withViewedSmallGroups,
} from '../../../shared/analytics/coverage-gaps';
import { sameYearsRequest, yearsRequest } from '../../../shared/analytics/dataset-outline';
import {
  atPeriod,
  PlayScale,
  referenceIn,
  viewHoldsAt,
} from '../../../shared/analytics/period-range';
import {
  PUBLISHED,
  sameNeeds,
  ValueView,
  ViewContext,
  ViewedValues,
  viewNeeds,
  viewValues,
} from '../../../shared/analytics/value-view';
import { filterGroups, groupIndicators } from '../../../shared/indicators/indicator-groups';
import {
  isForbiddenPair,
  traitFormat,
  rankDirection,
} from '../../../shared/indicators/indicator-traits';
import { mapAttribution } from '../../../shared/map/attribution';
import { MapHighlight } from '../../../shared/map/map-highlight';
import { LegendSide } from '../../../shared/map/map-legend/map-legend.component';
import { valuesBreak } from '../../../shared/analytics/series-breaks';
import { breaksWithin } from '../explore-breaks';
import { ExploreMap } from '../explore-map.service';
import { ExploreQuery } from '../explore-query.service';
import { ExploreSelection } from '../explore-selection.service';
import { ExploreValues } from '../explore-values.service';
import { ExploreWords } from '../explore-words.service';
import {
  clampSplit,
  comparePeriod,
  DEFAULT_SPLIT,
  earlierPeriods,
  parseSplit,
  parseSwipe,
  sameSwipe,
  SwipeChoice,
  splitQuery,
  swipeQuery,
} from './swipe-state';

const NO_EXTRA: ReadonlyMap<string, ObservationIndex> = new Map();

/**
 * The swipe map's state (UX wave 6, ADR-0080): what the left side compares (an earlier period of the indicator shown,
 * or another indicator of the same period and level), where the divider stands, the left side's values (only the years
 * it shows are loaded, `yearsRequest`) and the colour scales: one over both periods, or one per indicator. The
 * comparison is in the address (`swipe`, `split`; `swipe-state.ts`), written by the page's link sync.
 */
@Injectable()
export class ExploreSwipe {
  private readonly catalog = inject(CatalogStore);
  private readonly geography = inject(GeographyStore);
  private readonly observations = inject(ObservationStore);
  private readonly query = inject(ExploreQuery);
  private readonly selection = inject(ExploreSelection);
  private readonly values = inject(ExploreValues);
  private readonly words = inject(ExploreWords);
  private readonly layers = inject(ExploreMap);

  /** The comparison asked for: the link's, then the user's (an echo of this page's own write is not the link's). */
  private readonly asked = linkedSignal<string | undefined, SwipeChoice | null>({
    source: () => this.query.link.swipe(),
    computation: (now, previous) =>
      !previous || this.query.fromOutside('swipe', previous.source, now)
        ? parseSwipe(now)
        : previous.value,
  });
  /** Where the divider was left (the link's `split`, a released drag, a key): what the address keeps. */
  private readonly settledSplit = linkedSignal<string | undefined, number>({
    source: () => this.query.link.split(),
    computation: (now, previous) =>
      !previous || this.query.fromOutside('split', previous.source, now)
        ? parseSplit(now)
        : previous.value,
  });
  /** Where the divider stands now, also while it is dragged (percent of the map's width from the left). */
  readonly split = linkedSignal(() => this.settledSplit());

  /** The indicator shown at the map level and period, as the value views see it. */
  private readonly mainContext = computed<ViewContext | null>(() => {
    const option = this.selection.option();
    const level = this.selection.mapLevel();
    const period = this.selection.selectedPeriod();
    return option && level && period
      ? {
          subject: { dataset: option.dataset, indicator: option.indicator, level, period },
          periods: this.selection.periods(),
          datasets: this.catalog.datasets(),
        }
      : null;
  });

  /**
   * The periods before the one shown where the value view holds (a change needs its start), latest first. During a play:
   * before its last period, so the left side holds still while the right side plays, also through its own period.
   */
  readonly earlier = computed(() => {
    const context = this.mainContext();
    const view = this.values.valueView();
    const before = this.values.scaleRange()?.to ?? this.selection.selectedPeriod();
    return earlierPeriods(this.selection.periods(), before).filter(
      (p) => !context || viewHoldsAt(view, context, p),
    );
  });
  readonly earlierOptions = computed(() =>
    this.earlier().map((p) => ({ value: p, label: formatPeriod(p) })),
  );

  private readonly optionsByKey = computed(
    () => new Map(this.catalog.indicatorOptions().map((o) => [o.key, o] as const)),
  );
  /**
   * The indicators the left side may show: mapped at the level shown, published for the period shown, not the one on
   * the right, and never a pair the traits forbid (justice beside civic or identity values, ADR-0048).
   */
  readonly indicatorGroups = computed(() => {
    const option = this.selection.option();
    const level = this.selection.mapLevel();
    const period = this.selection.selectedPeriod();
    if (!option || !level || !period) {
      return [];
    }
    const byKey = this.optionsByKey();
    return filterGroups(groupIndicators(this.catalog.indicatorOptions(), level), (key) => {
      const other = byKey.get(key);
      return (
        !!other &&
        key !== option.key &&
        other.dataset.periods.includes(period) &&
        !isForbiddenPair(option.indicator, other.indicator)
      );
    });
  });
  private readonly offeredKeys = computed(
    () => new Set(this.indicatorGroups().flatMap((g) => g.items.map((i) => i.value))),
  );

  /** The comparison shown (null: off): the one asked for, when it can be shown with the indicator and period shown. */
  readonly shown = computed<SwipeChoice | null>(
    () => {
      const asked = this.asked();
      if (!asked) {
        return null;
      }
      if (asked.kind === 'period') {
        const period = comparePeriod(this.earlier(), asked.period);
        return period ? { kind: 'period', period } : null;
      }
      return this.offeredKeys().has(indicatorKey(asked.ref)) ? asked : null;
    },
    { equal: sameSwipe },
  );
  readonly on = computed(() => this.shown() !== null);
  readonly mode = computed(() => this.shown()?.kind ?? null);
  /** The earlier period on the left (two periods). */
  readonly leftPeriod = computed(() => {
    const shown = this.shown();
    return shown?.kind === 'period' ? shown.period : null;
  });
  /** The other indicator on the left (two indicators). */
  readonly compareOption = computed<IndicatorOption | undefined>(() => {
    const shown = this.shown();
    return shown?.kind === 'indicator'
      ? this.optionsByKey().get(indicatorKey(shown.ref))
      : undefined;
  });
  readonly compareKey = computed(() => this.compareOption()?.key ?? null);
  /** Whether there is anything to compare with: an earlier period, or another indicator. */
  readonly canCompare = computed(() => this.earlier().length > 0 || this.offeredKeys().size > 0);

  /** The address of the comparison shown; nothing when it is off (old links stay as they were). */
  readonly queryParams = computed<Readonly<Record<'swipe' | 'split', string | null>>>(() => {
    const left = this.leftPeriod();
    // A play can show the left side's own period or an earlier one: a link to that frame could not compare them.
    const opens =
      left === null ||
      earlierPeriods(this.selection.periods(), this.selection.selectedPeriod()).includes(left);
    return {
      swipe: opens ? swipeQuery(this.shown()) : null,
      split: opens && this.on() ? splitQuery(this.settledSplit()) : null,
    };
  });

  // ── What the user does ──
  /** Turns the comparison on: an earlier period when there is one, else another indicator. */
  start(): void {
    this.setMode(this.earlier().length > 0 ? 'period' : 'indicator');
  }
  stop(): void {
    this.asked.set(null);
    this.settledSplit.set(DEFAULT_SPLIT);
  }
  setMode(kind: SwipeChoice['kind']): void {
    if (kind === 'period') {
      const period = comparePeriod(this.earlier(), null);
      this.asked.set(period ? { kind: 'period', period } : null);
      return;
    }
    const first = this.indicatorGroups()[0]?.items[0]?.value;
    const ref = first ? parseIndicatorKey(first) : null;
    this.asked.set(ref ? { kind: 'indicator', ref } : null);
  }
  setPeriod(period: string): void {
    this.asked.set({ kind: 'period', period });
  }
  setIndicator(key: string): void {
    const ref = parseIndicatorKey(key);
    if (ref) {
      this.asked.set({ kind: 'indicator', ref });
    }
  }
  /** Moves the divider while it is dragged; the address follows on {@link settle}. */
  moveSplit(split: number): void {
    this.split.set(clampSplit(split));
  }
  /** Leaves the divider where it is (a released drag) or at `split` (a key): the address follows. */
  settle(split: number = this.split()): void {
    this.settledSplit.set(clampSplit(split));
    this.split.set(clampSplit(split));
  }

  // ── The left side's values ──
  /** The other indicator's periods per level (two indicators); the indicator shown uses the page's outline. */
  private readonly compareOutline = rxResource({
    params: () => this.compareOption()?.dataset.id,
    stream: ({ params }) => this.observations.outline(params),
  });
  /** Only the year the left side shows (ADR-0009 amendment; all of a one-file dataset). */
  private readonly request = computed(
    () => {
      const left = this.leftPeriod();
      const option = this.selection.option();
      if (left && option) {
        return yearsRequest(valueOf(this.selection.outline), option.dataset.id, [left]);
      }
      const other = this.compareOption();
      return other
        ? yearsRequest(valueOf(this.compareOutline), other.dataset.id, [
            this.selection.selectedPeriod(),
          ])
        : undefined;
    },
    { equal: sameYearsRequest },
  );
  private readonly index = rxResource({
    params: () => this.request(),
    stream: ({ params }) => this.observations.request(params),
  });
  /** What the left side maps: the indicator shown at the earlier period, or the other indicator at the period shown. */
  private readonly leftContext = computed<ViewContext | null>(() => {
    const main = this.mainContext();
    const left = this.leftPeriod();
    if (main && left) {
      return atPeriod(main, left);
    }
    const other = this.compareOption();
    return main && other
      ? {
          subject: { ...main.subject, dataset: other.dataset, indicator: other.indicator },
          periods: [],
          datasets: main.datasets,
        }
      : null;
  });
  /** Two periods show the same value view on both sides; another indicator shows its published values. */
  private readonly leftView = computed<ValueView>(() =>
    this.leftPeriod() ? this.values.valueView() : PUBLISHED,
  );
  private readonly needs = computed(
    () => {
      const context = this.leftContext();
      return context ? viewNeeds(this.leftView(), context) : [];
    },
    { equal: sameNeeds },
  );
  private readonly extra = rxResource({
    params: () => (this.needs().length > 0 ? this.needs() : undefined),
    stream: ({ params }) => this.observations.viewInputs(params),
  });

  /** The left side's values as the value view gives them; null while they load. */
  readonly viewed = computed<ViewedValues | null>(() => {
    const context = this.leftContext();
    const index = valueOf(this.index);
    if (!context || !index || index.datasetId !== context.subject.dataset.id) {
      return null;
    }
    const view = this.leftView();
    if (view.kind !== 'published' && this.extra.isLoading()) {
      return null;
    }
    return viewValues(view, {
      ...context.subject,
      countryCode: this.geography.countryCode,
      placeIds: this.selection.placeIds(),
      index,
      extra: valueOf(this.extra) ?? NO_EXTRA,
      context,
    });
  });
  readonly leftValues = computed<ReadonlyMap<string, number>>(() =>
    this.unlike() ? new Map() : (this.viewed()?.values() ?? new Map()),
  );
  /**
   * One side of two periods shows the computed view and the other cannot (its change crosses a break in the series, or
   * starts after it): the left has no value then, for its published ones are not in the unit both sides share.
   */
  private readonly unlike = computed(() => {
    const right = this.values.viewed();
    const left = this.viewed();
    return (
      !!this.leftPeriod() &&
      !!right &&
      !!left &&
      (left.unavailable === null) !== (right.unavailable === null)
    );
  });
  readonly loading = computed(
    () =>
      this.on() &&
      (this.index.isLoading() || this.extra.isLoading() || this.compareOutline.isLoading()),
  );
  readonly failed = computed(
    () =>
      this.on() && (!!this.index.error() || !!this.extra.error() || !!this.compareOutline.error()),
  );
  /** Loaded, and no place of the level has a value on the left (the other indicator lacks this level or period). */
  readonly leftEmpty = computed(
    () => this.on() && !this.loading() && !this.failed() && this.leftValues().size === 0,
  );
  private readonly leftMeasured = computed(() => {
    const subject = this.leftContext()?.subject;
    return withViewedSmallGroups(
      splitCoverageGaps(
        this.leftValues(),
        valueOf(this.index),
        subject?.dataset,
        subject?.indicator.id,
        subject?.period,
      ),
      this.viewed(),
    );
  });

  private readonly breaks = breaksWithin(
    computed(() => {
      const from = this.leftPeriod();
      const to = this.selection.selectedPeriod();
      return from && to ? { from, to } : null;
    }),
  );
  /**
   * Two periods with a break in the series between them (ADR-0106): one colour scale, but not one method. Why, and the
   * earliest period the left side can show instead (null: none offered); null when nothing is wrong.
   */
  readonly broken = computed(() => {
    const from = this.leftPeriod();
    const to = this.selection.selectedPeriod();
    const breaks = this.breaks();
    if (!from || !to || !breaks?.length || this.leftValues().size === 0) {
      return null;
    }
    const { text, start } = valuesBreak(breaks, from, to);
    return { text, start: this.earlierOptions().find((o) => o.value === start) ?? null };
  });

  // ── Colours ──
  /**
   * Two periods: one scale over the measured values of both, the country's value in the period shown as reference
   * (as Explore's play does), so a colour means the same value on both sides. Null otherwise or while loading. During a
   * play, the play's fixed scale (`scaleRange`), widened by the left side's values when its period is not one played.
   */
  private readonly sharedScale = computed<ColorScale | null>(() => {
    if (!this.leftPeriod() || !this.viewed()) {
      return null;
    }
    const period = this.selection.selectedPeriod() ?? '';
    const range = this.values.scaleRange();
    const left = this.leftMeasured().measured.values();
    const right = range?.values ?? [...this.values.measured().measured.values()];
    return indicatorScale(
      range && this.playedIn(range) ? right : [...left, ...right],
      this.values.scaleIndicator(),
      range?.reference ?? {
        value: this.values.nationalValue(),
        label: referenceIn(this.selection.countryName(), period),
      },
      period,
    );
  });
  /** Whether the left side's period is among the periods a play goes through (its values are then in the scale). */
  private playedIn(range: PlayScale): boolean {
    const periods = this.selection.periods(); // latest first
    const at = periods.indexOf(this.leftPeriod() ?? '');
    return at >= periods.indexOf(range.to) && at <= periods.indexOf(range.from);
  }
  /** The right map's scale while two periods are compared; null: the page's own. */
  readonly rightScale = computed(() => {
    const shared = this.sharedScale();
    return shared ? withCoverageGaps(shared, this.values.measured()) : null;
  });
  /** The page map's scale: the shared one while two periods are compared, else its own. */
  readonly mapScale = computed<ColorScale>(() => this.rightScale() ?? this.values.scale());
  /** The left map's scale: the shared one, or the other indicator's own. */
  readonly leftScale = computed<ColorScale>(() => {
    const shared = this.sharedScale();
    if (shared) {
      return withCoverageGaps(shared, this.leftMeasured());
    }
    const other = this.compareOption()?.indicator;
    const viewed = this.viewed();
    return withCoverageGaps(
      indicatorScale(
        [...this.leftMeasured().measured.values()],
        other
          ? {
              direction: other.direction,
              aggregation: viewed?.aggregation ?? other.aggregation,
              sensitivity: other.sensitivity,
              categories: other.categories,
              moneyBasis: other.moneyBasis,
              ...(other.reference ? { reference: other.reference } : {}),
            }
          : undefined,
        { value: viewed?.countryValue, label: this.selection.countryName() },
        this.selection.selectedPeriod(),
      ),
      this.leftMeasured(),
    );
  });

  // ── The legend entry pointed at (UX wave, legend hover) ──
  /** Lights an entry's places on the left map; another comparison starts with none. */
  readonly leftHighlight = linkedSignal<SwipeChoice | null, MapHighlight>({
    source: this.shown,
    computation: () => null,
  });
  /** The same on the right map; two periods share one legend, which lights both. */
  readonly rightHighlight = linkedSignal<SwipeChoice | null, MapHighlight>({
    source: this.shown,
    computation: () => null,
  });
  highlightBoth(entry: MapHighlight): void {
    this.leftHighlight.set(entry);
    this.rightHighlight.set(entry);
  }
  /** Both sides' values for the one legend of two periods, left first. */
  readonly sides = computed<readonly LegendSide[]>(() => [
    { label: this.leftLabel(), values: this.leftValues(), scale: this.leftScale() },
    {
      label: this.rightLabel(),
      values: this.values.shownValues(),
      scale: this.rightScale() ?? this.values.scale(),
    },
  ]);

  // ── Words, numbers and credits of the left side ──
  /** What the left map's ranks follow: none for a total (ADR-0097). */
  readonly leftDirection = computed(() => {
    const indicator = (this.compareOption() ?? this.selection.option())?.indicator;
    return rankDirection(
      indicator && {
        direction: indicator.direction,
        aggregation: this.viewed()?.aggregation ?? indicator.aggregation,
      },
    );
  });
  readonly leftFormat = computed(() => {
    const other = this.compareOption();
    if (!other) {
      return this.values.formatFn();
    }
    const viewed = this.viewed();
    const unit = viewed?.unit ?? other.indicator.unit;
    const decimals = viewed?.decimals ?? other.indicator.decimals;
    return traitFormat(other.indicator, (v: number) => formatValue(v, unit, decimals));
  });
  /** A left value's flag and, for a computed one, its inputs (as the right map's tooltip says them). */
  readonly leftFlagOf = computed(() => {
    const viewed = this.viewed();
    return (id: string) =>
      [viewed?.describe?.(id), viewed?.flag(id)?.label].filter((t) => !!t).join('; ') || null;
  });
  /** The left side's label pill: the earlier period, or the other indicator's name. */
  readonly leftLabel = computed(() => {
    const other = this.compareOption();
    return other ? other.indicator.name : formatPeriod(this.leftPeriod());
  });
  /** The right side's label pill: the period shown, or the indicator shown (with its view's label). */
  readonly rightLabel = computed(() =>
    this.compareOption() ? this.words.valueName() : this.words.periodLabel(),
  );
  /** The left legend's title (two indicators): the other indicator and the period. */
  readonly leftTitle = computed(() => {
    const other = this.compareOption();
    return other
      ? withKindLabel(`${other.indicator.name}, ${this.words.periodLabel()}`, other.indicator)
      : '';
  });
  /** The one legend's title (two periods): both periods on one scale. */
  readonly sharedTitle = computed(() => {
    const name = this.words.valueName();
    const left = formatPeriod(this.leftPeriod());
    const right = this.words.periodLabel();
    return $localize`:Title of the one map legend while two periods are compared side by side, e.g. Population, 2015 and 2024, one colour scale for both@@exploreSwipe.legend.shared:${name}:indicator:, ${left}:left: and ${right}:right:, one colour scale for both`;
  });
  /** The left map's accessible name. */
  readonly mapLabel = computed(() => {
    const left = this.leftLabel();
    const level = this.words.levelNoun();
    return $localize`:Accessible name of the second map, left of the divider; left is a period or an indicator name, level a level name in lower case@@exploreSwipe.map.label:Comparison map of ${left}:left: by ${level}:level:, left of the divider`;
  });
  /** The left map's credits: its boundaries, and its dataset's own licence when it has one (ADR-0018). */
  readonly attribution = computed(() =>
    mapAttribution(
      this.layers.attributionFor(this.selection.mapLevel()),
      [(this.compareOption() ?? this.selection.option())?.dataset],
      (ids) => this.catalog.sources(ids),
    ),
  );
  /** The sources of both sides (the other indicator's added), each once. */
  readonly sources = computed<SourceInfo[]>(() => {
    const main = this.selection.sources();
    const other = this.compareOption();
    if (!other) {
      return main;
    }
    const seen = new Set(main.map((s) => s.id));
    return [
      ...main,
      ...this.catalog.sources(other.dataset.sourceIds).filter((s) => !seen.has(s.id)),
    ];
  });

  /**
   * What the opening link asked that could not be shown, in words (null: nothing); a comparison that cannot be shown
   * is dropped, so it does not come back later by itself. Called once, when the link is judged.
   */
  linkNotice(): string | null {
    const asked = this.asked();
    if (!asked) {
      return null;
    }
    const shown = this.shown();
    const name = this.selection.option()?.indicator.name ?? '';
    const period = this.words.periodLabel();
    if (asked.kind === 'period') {
      if (shown?.kind === 'period' && shown.period === asked.period) {
        return null;
      }
      const raw = asked.period;
      if (shown?.kind === 'period') {
        const instead = formatPeriod(shown.period);
        return $localize`:Link notice; raw is the period from the link, current the period shown, instead the earlier period compared instead, e.g. 2015@@exploreSwipe.notice.period:${name}:indicator: has no period “${raw}:raw:” before ${period}:current:; comparing with ${instead}:instead:.`;
      }
      this.asked.set(null);
      return $localize`:Link notice; the indicator shown has no period before the one shown, so the two maps are not compared@@exploreSwipe.notice.noEarlier:${name}:indicator: has no period before ${period}:current: to compare with.`;
    }
    if (shown) {
      return null;
    }
    this.asked.set(null);
    const raw = swipeQuery(asked) ?? '';
    return $localize`:Link notice; raw is the dataset.indicator from the link that cannot be shown beside the indicator shown@@exploreSwipe.notice.indicator:“${raw}:raw:” cannot be compared with ${name}:indicator: on this map.`;
  }
}
