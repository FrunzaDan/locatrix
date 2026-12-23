import { computed, inject, Injectable, linkedSignal, signal } from '@angular/core';
import { IndicatorOption } from '../../../core/stores/catalog-store.service';
import { GeographyStore } from '../../../core/stores/geography-store.service';
import {
  comparisonText,
  indicatorReference,
  referenceScale,
  verdictOf,
} from '../../../shared/colour/color-scale';
import {
  AxisSpec,
  ScatterPoint,
} from '../../../shared/charts/scatter-chart/scatter-chart.component';
import { lowerFirst } from '../../../core/i18n/text';
import { formatPeriod, formatValue } from '../../../core/i18n/format';
import { combineInputsText } from './axis-combine';
import { readAgreement } from './correlation-reading';
import { isSensitive } from '../../../shared/indicators/indicator-traits';
import { alphabetical, farthestFromTrend } from './correlation-extremes';
import type { LinearFit } from '../../../shared/analytics/stats';
import { valueOf } from '../../../core/stores/resource-value';
import { ObservationIndex } from '../../../shared/analytics/observation-index';
import { valueFlag } from '../../../shared/analytics/flags';
import { breaksInSpan, flagsOfChange } from '../../../shared/analytics/series-breaks';
import { percentChange } from '../../../shared/analytics/computed-values';
import { BUBBLE_DEFAULT, bubbleDiameter, sizeKeyValues } from './correlation-options';
import { formatLocale } from '../../../core/i18n/locale';
import { changeInputs, inputFlags, placeCount } from './correlation-texts';
import {
  ABOVE_TREND,
  BELOW_TREND,
  FURTHEST_ABOVE,
  FURTHEST_BELOW,
  higherIn,
  lowerIn,
} from './gallery-texts';
import { AxisChange, ChangePeriods, CorrelationPoint, MIN_PLACES } from './correlation-model';
import { CorrelationSelection } from './correlation-selection.service';
import { CorrelationData } from './correlation-data.service';
import { CorrelationExamples } from './correlation-examples.service';
import { CorrelationReading } from './correlation-reading.service';
import { DotGroup, dotGroups } from './correlation-dot-groups';
import { labelOrder } from './label-order';

/** Everything the 2D chart draws (held while the next case loads). */
export interface ChartFrame {
  readonly points: readonly ScatterPoint[];
  readonly x: AxisSpec;
  readonly y: AxisSpec;
  readonly trend: LinearFit | null;
  readonly identity: boolean;
  readonly labelled: readonly string[];
  /** Every place in the order the chart tries to write its name (`labelOrder`): `labelled` first. */
  readonly labelOrder: readonly string[];
  readonly logX: boolean;
  readonly logY: boolean;
}

/** One side of the places far from the line: its heading and places (real values, as published or computed). */
export interface ExtremeSide {
  readonly heading: string;
  readonly places: readonly ScatterPoint[];
}

/** The places far from the line under the 2D chart; `ranked`: farthest first (never for sensitive data). */
export interface Extremes {
  readonly ranked: boolean;
  readonly above: ExtremeSide;
  readonly below: ExtremeSide;
}

/**
 * What the correlation charts draw: each dot's rating colour, size and tooltip lines, the keys under the chart, the 2D
 * frame held while the next case loads, and the places far from the line. Provided by `lx-correlation-panel`.
 */
@Injectable()
export class CorrelationChart {
  private readonly geography = inject(GeographyStore);
  private readonly selection = inject(CorrelationSelection);
  private readonly data = inject(CorrelationData);
  private readonly examples = inject(CorrelationExamples);
  private readonly reading = inject(CorrelationReading);

  // ---- Colours, sizes and details of the dots ----

  /**
   * Bubbles coloured like the maps: by an axis with a better/worse direction (Y first, then X; ADR-0015), else by Y
   * against its reference without one (green higher, yellow lower). The reference is the axis's national value for a
   * rate, else the average of the places shown (`indicatorReference`); for a computed % change, the same computation on
   * the national values when both are published (ADR-0030). The tooltip says it in words.
   */
  readonly bubbleRating = computed(() => {
    const points = this.data.points();
    if (points.length === 0) {
      return null;
    }
    const country = this.geography.country()?.name ?? this.geography.countryCode;
    const axes = [
      {
        axis: 'y' as const,
        option: this.selection.yOption(),
        index: valueOf(this.data.yIndex),
        period: this.selection.yPeriod(),
        change: this.selection.yChange(),
        spec: this.data.yAxis(),
      },
      {
        axis: 'x' as const,
        option: this.selection.xOption(),
        index: valueOf(this.data.xIndex),
        period: this.selection.xPeriod(),
        change: this.selection.xChange(),
        spec: this.data.xAxis(),
      },
    ];
    const chosen = axes.find((a) => a.option?.indicator.direction) ?? axes[0];
    const { axis, option, index, period, change, spec } = chosen;
    if (!option) {
      return null;
    }
    const nationalAt = (p: string | undefined) =>
      index && p && index.datasetId === option.dataset.id
        ? index.value(option.indicator.id, this.geography.countryCode, p)
        : undefined;
    const startValue = change ? nationalAt(change.from) : undefined;
    const endValue = nationalAt(period);
    // No national change across a break in the series (ADR-0106).
    const code = this.geography.countryCode;
    const broken =
      !!change &&
      !!breaksInSpan([index], option.dataset, option.indicator.id, change.from, change.to, [
        code,
      ]).of(code);
    const national = change
      ? !broken && startValue !== undefined && endValue !== undefined
        ? (percentChange(startValue, endValue) ?? undefined)
        : undefined
      : endValue;
    const values = points.map((p) => (axis === 'y' ? p.y : p.x));
    // A % change is compared with the national change (computed alike) whatever the indicator adds up to.
    const reference = indicatorReference(
      values,
      // A cited target (ADR-0057) colours the maps; the dots keep the national value or the average, whose key
      // this panel words.
      change
        ? { direction: option.indicator.direction, aggregation: 'none' }
        : { ...option.indicator, reference: undefined },
      { value: national, label: country },
    );
    return reference
      ? {
          axis,
          name: change ? spec.label : option.indicator.name,
          reference,
          value: formatValue(reference.value, spec.unit, spec.decimals),
        }
      : null;
  });

  /** Diameter of each dot sized by population, and the key under the chart. */
  readonly sizeKey = computed(() => {
    const option = this.data.sizeOption();
    if (!this.data.sizeActive() || !option) {
      return null;
    }
    const values = this.data.sizeValues();
    const shown = this.data.points();
    const max = Math.max(0, ...shown.map((p) => values.get(p.id) ?? 0));
    const unsized = shown.filter((p) => values.get(p.id) === undefined).length;
    const name = `${option.indicator.name} (${formatPeriod(this.data.sizePeriod())})`;
    return {
      name,
      max,
      unsized,
      unsizedText: unsized > 0 ? unsizedText(unsized, name) : null,
      items: sizeKeyValues(max).map((v) => ({
        d: bubbleDiameter(v, max),
        label: formatValue(v, option.indicator.unit, 0),
      })),
    };
  });

  /** The scale that colours the dots against the reference; null when they are not rated. */
  private readonly ratingScale = computed(() => {
    const rating = this.bubbleRating();
    return rating
      ? referenceScale(
          this.data.points().map((p) => (rating.axis === 'x' ? p.x : p.y)),
          rating.reference,
        )
      : null;
  });

  /** The dots by the side of the reference their colour says, for the key's swatches (hover wave, idea 2). */
  readonly dotGroups = computed<DotGroup[]>(() => {
    const rating = this.bubbleRating();
    const scale = this.ratingScale();
    return rating && scale
      ? dotGroups(
          this.data.points().map((p) => ({ id: p.id, value: rating.axis === 'x' ? p.x : p.y })),
          scale,
          rating.reference,
        )
      : [];
  });

  /** The dots brought out while the reader points at a swatch of the key; null when none. */
  readonly focusIds = signal<readonly string[] | null>(null);

  /** The points as drawn: rating colour and its words, size, and the inputs of computed values in the tooltip. */
  readonly chartPoints = computed<CorrelationPoint[]>(() => {
    const points = this.data.points();
    const rating = this.bubbleRating();
    const ratedValue = (p: CorrelationPoint) => (rating?.axis === 'x' ? p.x : p.y);
    const scale = this.ratingScale();
    const size = this.sizeKey();
    const sizeValues = this.data.sizeValues();
    const sizeOption = this.data.sizeOption();
    const computedAxes = [
      {
        option: this.selection.xOption(),
        values: this.data.xValues(),
        index: valueOf(this.data.xIndex),
      },
      {
        option: this.selection.yOption(),
        values: this.data.yValues(),
        index: valueOf(this.data.yIndex),
      },
      ...(this.selection.is3d()
        ? [
            {
              option: this.selection.zOption(),
              values: this.data.zValues(),
              index: valueOf(this.data.zIndex),
            },
          ]
        : []),
    ];
    return points.map((p) => {
      const population = sizeValues.get(p.id);
      const details = [
        ...computedAxes.flatMap(({ option, values, index }) =>
          option && values.change ? this.changeDetails(p.id, option, values.change, index) : [],
        ),
        // A value computed from two indicators (ADR-0092): the published values it comes from.
        ...(['x', 'y', 'z'] as const).flatMap((key, i) => {
          const c = this.selection.axisCombine(key).active();
          const values = computedAxes[i]?.values;
          if (!c || !values?.combined || values.change) {
            return [];
          }
          const side = (o: typeof c.a, v: number | undefined, period: string) => ({
            name: o.indicator.name,
            value: formatValue(v, o.indicator.unit, o.indicator.decimals),
            period: formatPeriod(period),
          });
          return [
            combineInputsText(
              side(c.a, values.combined.a.get(p.id), c.aPeriod),
              side(c.b, values.combined.b.get(p.id), c.bPeriod),
            ),
          ];
        }),
        ...(size && sizeOption && population !== undefined
          ? [
              `${size.name}: ${formatValue(population, sizeOption.indicator.unit, sizeOption.indicator.decimals)}`,
            ]
          : []),
      ];
      const value = ratedValue(p);
      return {
        ...p,
        ...(rating && scale
          ? {
              color: scale.colorFor(value),
              note: `${rating.name}: ${lowerFirst(
                comparisonText(
                  verdictOf(value, rating.reference.value, rating.reference.direction),
                  rating.reference,
                ),
              )}`,
            }
          : {}),
        ...(size
          ? population === undefined
            ? { size: BUBBLE_DEFAULT, unsized: true }
            : { size: bubbleDiameter(population, size.max) }
          : {}),
        ...(details.length > 0 ? { details } : {}),
      };
    });
  });

  /** A computed % change's inputs and their flags, for a dot's tooltip. */
  private changeDetails(
    id: string,
    option: IndicatorOption,
    change: AxisChange,
    index: ObservationIndex | undefined,
  ): string[] {
    const { unit, decimals, name } = option.indicator;
    const from = formatPeriod(change.from);
    const to = formatPeriod(change.to);
    const lines = [
      changeInputs(
        name,
        from,
        formatValue(change.start.get(id), unit, decimals),
        to,
        formatValue(change.end.get(id), unit, decimals),
      ),
    ];
    const flags = this.changeFlagsOf(id, option, change, index);
    return flags ? [...lines, inputFlags(flags)] : lines;
  }

  /** The flags of a computed value's inputs, each with its period ("provisional, 2024"); null when none. */
  changeFlagsOf(
    id: string,
    option: IndicatorOption,
    change: ChangePeriods,
    index: ObservationIndex | undefined,
  ): string | null {
    if (!index || index.datasetId !== option.dataset.id) {
      return null;
    }
    const flag = (p: string) => valueFlag(option.dataset, index.flag(option.indicator.id, id, p));
    const flags = flagsOfChange(
      option.dataset,
      { period: change.from, flag: flag(change.from) },
      { period: change.to, flag: flag(change.to) },
    );
    return flags.length > 0 ? flags.map((f) => f.label).join('; ') : null;
  }

  /**
   * The order in which the 2D and 3D charts try to write place names where they have room (`label-order.ts`): the
   * places the reading names first; on sensitive data only those (ADR-0048).
   */
  readonly labelOrder = computed(() => {
    const options = [
      this.selection.xOption(),
      this.selection.yOption(),
      ...(this.selection.is3d() ? [this.selection.zOption()] : []),
    ];
    const sensitive = options.some((o) => isSensitive(o?.indicator));
    return labelOrder(this.data.plotted(), this.reading.labelledIds(), sensitive);
  });

  // ---- Cases that move (analytics wave) ----

  /** What the 2D chart draws, once its places are known. */
  private readonly freshFrame = computed<ChartFrame | null>(() =>
    this.data.points().length < MIN_PLACES
      ? null
      : {
          points: this.chartPoints(),
          x: this.data.xAxis(),
          y: this.data.yAxis(),
          trend: this.examples.identity() ? null : (this.reading.reading()?.fit ?? null),
          identity: this.examples.identity(),
          labelled: this.reading.labelledIds(),
          labelOrder: this.labelOrder(),
          logX: this.data.logOn().x,
          logY: this.data.logOn().y,
        },
  );
  /**
   * The 2D chart's frame, held while the next case loads: the chart stays, then each place's dot moves from where it
   * was to where it is now (ECharts universal transition, keyed by place id; none under reduced motion).
   */
  readonly chartFrame = linkedSignal<
    { readonly busy: boolean; readonly frame: ChartFrame | null },
    ChartFrame | null
  >({
    source: () => {
      const busy = this.data.loading();
      return { busy, frame: busy ? null : this.freshFrame() };
    },
    computation: (s, previous) => (s.busy ? (previous?.value ?? null) : s.frame),
  });
  /** The 2D result stays on screen (its chart held, its numbers replaced by "Loading") while the next case loads. */
  readonly holding = computed(
    () => this.data.loading() && !this.selection.is3d() && this.chartFrame() !== null,
  );

  /**
   * Under the 2D chart, the places furthest above and below the trend (top 3 each, from the line in the plotted values),
   * or for a two-source example those furthest above and below the 45° line ("Higher in Y than X"). Sensitive
   * indicators are never ranked (ADR-0048): for them only the places the chart already names as far from the trend
   * (at least two standard deviations), in alphabetical order, with no ordering words; none for a two-source one.
   */
  readonly extremes = computed<Extremes | null>(() => {
    const xo = this.selection.xOption();
    const yo = this.selection.yOption();
    const points = this.data.points();
    if (this.selection.is3d() || !xo || !yo || points.length < MIN_PLACES) {
      return null;
    }
    const sensitive = isSensitive(xo.indicator) || isSensitive(yo.indicator);
    const byId = new Map(points.map((p) => [p.id, p]));
    const real = (ps: readonly { readonly id: string }[]) =>
      ps.flatMap((p) => (byId.has(p.id) ? [byId.get(p.id)!] : []));
    const make = (ranked: boolean, above: ExtremeSide, below: ExtremeSide): Extremes | null =>
      above.places.length + below.places.length > 0 ? { ranked, above, below } : null;
    if (this.examples.identity()) {
      const agreement = readAgreement(points);
      return agreement && !sensitive
        ? make(
            true,
            { heading: higherIn(yo.indicator.name, xo.indicator.name), places: agreement.farAbove },
            { heading: lowerIn(yo.indicator.name, xo.indicator.name), places: agreement.farBelow },
          )
        : null;
    }
    const reading = this.reading.reading();
    if (!reading) {
      return null;
    }
    if (sensitive) {
      const locale = formatLocale();
      return make(
        false,
        { heading: ABOVE_TREND, places: alphabetical(real(reading.above), locale) },
        { heading: BELOW_TREND, places: alphabetical(real(reading.below), locale) },
      );
    }
    const far = farthestFromTrend(this.data.plotted(), reading.fit);
    return make(
      true,
      { heading: FURTHEST_ABOVE, places: real(far.above) },
      { heading: FURTHEST_BELOW, places: real(far.below) },
    );
  });

  /** The section under the chart as a one-item list, so a new case re-creates it (its lines rise again). */
  readonly extremesList = computed(() => {
    const e = this.extremes();
    return e ? [e] : [];
  });
}

function unsizedText(count: number, name: string): string {
  const places = placeCount(count);
  return $localize`:Under the dot size key; places such as 3 places, name such as Population (2024)@@data.correlationPanel.unsized:${places}:places: without a value of ${name}:indicator:: drawn at the default size, with a dashed ring.`;
}
