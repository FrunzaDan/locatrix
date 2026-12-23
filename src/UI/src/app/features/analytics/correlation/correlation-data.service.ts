import { computed, inject, Injectable, linkedSignal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { CatalogStore, IndicatorOption } from '../../../core/stores/catalog-store.service';
import { GeographyStore } from '../../../core/stores/geography-store.service';
import { ObservationStore } from '../../../shared/analytics/observation-store.service';
import { splitCoverageGaps } from '../../../shared/analytics/coverage-gaps';
import { AxisSpec } from '../../../shared/charts/scatter-chart/scatter-chart.component';
import { formatPeriod } from '../../../core/i18n/format';
import { settledFor, valueOf } from '../../../core/stores/resource-value';
import { sameYearsRequest, yearsRequest } from '../../../shared/analytics/dataset-outline';
import { ObservationIndex } from '../../../shared/analytics/observation-index';
import { percentChanges } from '../../../shared/analytics/computed-values';
import { spanPeriods } from '../../../shared/analytics/series-breaks';
import { PlaceNames } from '../../../shared/geography/place-names';
import {
  isYear,
  nonPositiveCount,
  populationIndicator,
  populationPeriod,
  shiftYear,
} from './correlation-options';
import { Choice, ON } from '../analytics-url-state';
import { changesAcross } from './axis-change';
import { changeLabel } from './correlation-texts';
import { AxisKey, AxisValues, ChangePeriods, CorrelationPoint } from './correlation-model';
import { CorrelationSelection } from './correlation-selection.service';
import { ActiveCombine, AxisCombineState } from './correlation-combine';
import { combinedAxisLabel, combinedDecimals, combinedUnit, combineValues } from './axis-combine';

/**
 * The correlation panel's data: each axis's observations (only the years shown of a dataset published per year,
 * ADR-0009 amendment), the population that sizes the dots (2D), the values as published, computed from two indicators
 * (ADR-0092) or as a computed % change, the places with every value, the log scales and the axes as drawn. Provided by
 * `lx-correlation-panel`.
 */
@Injectable()
export class CorrelationData {
  private readonly catalog = inject(CatalogStore);
  private readonly geography = inject(GeographyStore);
  private readonly placeNames = inject(PlaceNames);
  private readonly observations = inject(ObservationStore);
  private readonly selection = inject(CorrelationSelection);

  // ---- Observations ----

  /** The periods an axis shows: its own, or those of a % change with the ones between where the series may break. */
  private span(key: AxisKey): readonly (string | undefined)[] {
    const s = this.selection;
    const [option, periods, change, period] =
      key === 'x'
        ? [s.xBase(), s.xPeriodList(), s.xChange(), s.xPeriod()]
        : key === 'y'
          ? [s.yBase(), s.yPeriodList(), s.yChange(), s.yPeriod()]
          : [s.zBase(), s.zPeriodList(), s.zChange(), s.zPeriod()];
    return change ? spanPeriods(option?.dataset, periods, change.from, change.to) : [period];
  }

  /** Each axis's observations: only the years shown of a dataset published per year (ADR-0009 amendment). */
  private readonly xRequest = computed(
    () =>
      yearsRequest(valueOf(this.selection.xOutline), this.selection.xBase()?.dataset.id, [
        ...this.span('x'),
      ]),
    { equal: sameYearsRequest },
  );
  /** With a lag, every year Y can be shifted to, for the table of r by lag. */
  private readonly yRequest = computed(
    () => {
      const s = this.selection;
      const xp = s.xPeriod();
      const lagged = s.lagOn() && isYear(xp) ? s.lagList().map((k) => shiftYear(xp, k)) : [];
      return yearsRequest(valueOf(s.yOutline), s.yBase()?.dataset.id, [
        ...this.span('y'),
        ...lagged,
      ]);
    },
    { equal: sameYearsRequest },
  );
  private readonly zRequest = computed(
    () =>
      yearsRequest(valueOf(this.selection.zOutline), this.selection.zBase()?.dataset.id, [
        ...this.span('z'),
      ]),
    { equal: sameYearsRequest },
  );
  readonly xIndex = rxResource({
    params: () => this.xRequest(),
    stream: ({ params }) => this.observations.request(params),
  });
  readonly yIndex = rxResource({
    params: () => this.yRequest(),
    stream: ({ params }) => this.observations.request(params),
  });
  readonly zIndex = rxResource({
    params: () => this.zRequest(),
    stream: ({ params }) => this.observations.request(params),
  });

  /** The observations of each computed axis's second indicator (ADR-0092): its period, and the start of a % change. */
  readonly xWithIndex = this.withIndex(this.selection.xCombine);
  readonly yWithIndex = this.withIndex(this.selection.yCombine);
  readonly zWithIndex = this.withIndex(this.selection.zCombine);
  private withIndexOf(key: AxisKey) {
    return key === 'x' ? this.xWithIndex : key === 'y' ? this.yWithIndex : this.zWithIndex;
  }
  private withIndex(combine: AxisCombineState) {
    const request = computed(
      () => {
        const c = combine.active();
        return yearsRequest(
          valueOf(combine.outline),
          c?.b.dataset.id,
          c?.bFrom
            ? spanPeriods(c.b.dataset, combine.periodList(), c.bFrom, c.bPeriod)
            : [c?.bPeriod],
        );
      },
      { equal: sameYearsRequest },
    );
    return rxResource({
      params: () => request(),
      stream: ({ params }) => this.observations.request(params),
    });
  }

  // ---- Dot size by population (2D) ----

  /** The country's population published at the level, for X's period (the catalog's concepts, ADR-0057). */
  readonly sizeOption = computed(() => {
    if (this.selection.is3d()) {
      return undefined;
    }
    const ref = populationIndicator(
      this.catalog.datasets(),
      this.geography.countryCode,
      this.selection.chosenLevel(),
      this.selection.xPeriod(),
    );
    return this.catalog.indicatorOption(ref);
  });
  readonly sizeReason = computed(() => {
    const level = this.selection.levelNoun();
    return this.sizeOption()
      ? null
      : $localize`:Why dot size by population is off; level such as county@@data.correlationPanel.sizeNone:No population indicator is published by ${level}:level:.`;
  });
  readonly sizeChoice = computed(() => {
    const raw = this.selection.params.size();
    if (this.selection.is3d() || !raw) {
      return { value: false, rejected: null };
    }
    return raw === ON && this.sizeOption()
      ? { value: true, rejected: null }
      : { value: false, rejected: raw };
  });
  readonly sizeOn = linkedSignal<boolean>(() => this.sizeChoice().value);
  readonly sizeActive = computed(() => this.sizeOn() && !!this.sizeOption());
  private readonly sizeDatasetId = computed(() =>
    this.sizeActive() ? this.sizeOption()?.dataset.id : undefined,
  );
  readonly sizeOutline = rxResource({
    params: () => this.sizeDatasetId(),
    stream: ({ params }) => this.observations.outline(params),
  });
  /** The population period: X's year (the end of X's % change), else the latest before it, else the earliest. */
  readonly sizePeriod = computed(() => {
    const periods = this.selection
      .periodList(valueOf(this.sizeOutline), this.sizeOption())
      .slice()
      .reverse();
    return populationPeriod(periods, this.selection.xPeriod()) ?? undefined;
  });
  private readonly sizeRequest = computed(
    () => yearsRequest(valueOf(this.sizeOutline), this.sizeDatasetId(), [this.sizePeriod()]),
    { equal: sameYearsRequest },
  );
  readonly sizeIndex = rxResource({
    params: () => this.sizeRequest(),
    stream: ({ params }) => this.observations.request(params),
  });
  readonly sizeValues = computed<ReadonlyMap<string, number>>(() => {
    const index = valueOf(this.sizeIndex);
    const option = this.sizeOption();
    const period = this.sizePeriod();
    return this.sizeActive() &&
      index &&
      option &&
      period &&
      index.datasetId === option.dataset.id &&
      index.holds(period)
      ? index.valuesAt(option.indicator.id, period, this.selection.placeIds())
      : new Map();
  });

  // ---- Sources and loading ----

  private readonly axisSourceLists = computed(() => ({
    x: this.catalog.sources(this.selection.xBase()?.dataset.sourceIds ?? []),
    y: this.catalog.sources(this.selection.yBase()?.dataset.sourceIds ?? []),
    z: this.catalog.sources(this.selection.zBase()?.dataset.sourceIds ?? []),
  }));
  axisSources(key: AxisKey) {
    return this.axisSourceLists()[key];
  }
  /** The sources of a computed axis's second indicator (ADR-0092); none without one. */
  withSources(key: AxisKey) {
    return this.catalog.sources(
      this.selection.axisCombine(key).active()?.b.dataset.sourceIds ?? [],
    );
  }

  readonly sources = computed(() =>
    this.catalog.sources([
      ...new Set([
        // A computed axis's indicator carries the sources of both its indicators (ADR-0092).
        ...(this.selection.xOption()?.dataset.sourceIds ?? []),
        ...(this.selection.yOption()?.dataset.sourceIds ?? []),
        ...(this.selection.zOption()?.dataset.sourceIds ?? []),
        ...(this.sizeActive() ? (this.sizeOption()?.dataset.sourceIds ?? []) : []),
      ]),
    ]),
  );

  /** Both axes' observations are loaded (or failed) for the chosen indicators. */
  readonly ready = computed(() => {
    const s = this.selection;
    const x = s.xBase()?.dataset.id;
    const y = s.yBase()?.dataset.id;
    const z = s.zBase()?.dataset.id;
    const size = this.sizeDatasetId();
    // B's periods first; its observations only once the computed axis is in force (B's period known, units fit).
    const withSettled = (key: AxisKey) => {
      const combine = s.axisCombine(key);
      const b = combine.withOption()?.dataset.id;
      if (!b) {
        return true;
      }
      const active = combine.active();
      return (
        settledFor(b, combine.outline) &&
        (!active || settledFor(active.b.dataset.id, this.withIndexOf(key)))
      );
    };
    return (
      !!this.catalog.catalog() &&
      this.geography.entities().length > 0 &&
      (!x || settledFor(x, s.xOutline, this.xIndex)) &&
      (!y || settledFor(y, s.yOutline, this.yIndex)) &&
      (!z || settledFor(z, s.zOutline, this.zIndex)) &&
      withSettled('x') &&
      withSettled('y') &&
      (!s.is3d() || withSettled('z')) &&
      (!size || settledFor(size, this.sizeOutline, this.sizeIndex))
    );
  });
  /** The chosen indicators' periods or observations (or the population of the dot size) are loading. */
  readonly loading = computed(
    () =>
      this.selection.xOutline.isLoading() ||
      this.selection.yOutline.isLoading() ||
      this.selection.zOutline.isLoading() ||
      this.xIndex.isLoading() ||
      this.yIndex.isLoading() ||
      this.zIndex.isLoading() ||
      this.sizeOutline.isLoading() ||
      this.sizeIndex.isLoading() ||
      (['x', 'y', 'z'] as const).some(
        (k) => this.selection.axisCombine(k).outline.isLoading() || this.withIndexOf(k).isLoading(),
      ),
  );
  /** An axis's periods or observations could not be loaded. */
  readonly failed = computed(
    () =>
      !!this.selection.xOutline.error() ||
      !!this.selection.yOutline.error() ||
      !!this.selection.zOutline.error() ||
      !!this.xIndex.error() ||
      !!this.yIndex.error() ||
      !!this.zIndex.error() ||
      (['x', 'y', 'z'] as const).some(
        (k) => !!this.selection.axisCombine(k).outline.error() || !!this.withIndexOf(k).error(),
      ),
  );

  // ---- Values ----

  readonly xValues = computed(() =>
    this.axisValues(
      valueOf(this.xIndex),
      this.selection.xBase(),
      this.selection.xPeriod(),
      this.selection.xChange(),
      this.selection.xCombine.active(),
      valueOf(this.xWithIndex),
    ),
  );
  readonly yValues = computed(() =>
    this.axisValues(
      valueOf(this.yIndex),
      this.selection.yBase(),
      this.selection.yPeriod(),
      this.selection.yChange(),
      this.selection.yCombine.active(),
      valueOf(this.yWithIndex),
    ),
  );
  readonly zValues = computed(() =>
    this.axisValues(
      valueOf(this.zIndex),
      this.selection.zBase(),
      this.selection.zPeriod(),
      this.selection.zChange(),
      this.selection.zCombine.active(),
      valueOf(this.zWithIndex),
    ),
  );

  /** Places with a value on every axis (X, Y, and Z in 3D), as published or computed; `z` is 0 in 2D. */
  readonly points = computed<CorrelationPoint[]>(() => {
    const s = this.selection;
    const xi = valueOf(this.xIndex);
    const yi = valueOf(this.yIndex);
    const xp = s.xPeriod();
    const yp = s.yPeriod();
    const holds = (index: ObservationIndex | undefined, ...periods: (string | undefined)[]) =>
      !!index && periods.every((p) => p === undefined || index.holds(p));
    // A computed axis also needs its second indicator's observations (ADR-0092).
    const withHeld = (key: AxisKey) => {
      const c = s.axisCombine(key).active();
      const bi = valueOf(this.withIndexOf(key));
      return (
        !c ||
        (!!bi && bi.datasetId === c.b.dataset.id && holds(bi, c.bPeriod, c.bFrom ?? undefined))
      );
    };
    if (
      !xi ||
      !yi ||
      !s.xOption() ||
      !s.yOption() ||
      !xp ||
      !yp ||
      !holds(xi, xp, s.xChange()?.from) ||
      !holds(yi, yp, s.yChange()?.from) ||
      !withHeld('x') ||
      !withHeld('y')
    ) {
      return [];
    }
    const is3d = s.is3d();
    const zi = valueOf(this.zIndex);
    const zp = s.zPeriod();
    if (
      is3d &&
      (!zi || !s.zOption() || !zp || !holds(zi, zp, s.zChange()?.from) || !withHeld('z'))
    ) {
      return [];
    }
    // Coverage gaps ("none mapped", ADR-0027) are not measurements: left out of the correlation (see `gapsLeftOut`).
    const xs = this.xValues().measured;
    const ys = this.yValues().measured;
    const zs = this.zValues().measured;
    return s
      .places()
      .filter((c) => xs.has(c.id) && ys.has(c.id) && (!is3d || zs.has(c.id)))
      .map((c) => ({
        id: c.id,
        name: this.placeNames.name(c.id),
        x: xs.get(c.id)!,
        y: ys.get(c.id)!,
        z: is3d ? zs.get(c.id)! : 0,
      }));
  });

  // ---- Log scales ----

  /** Places with a value of 0 or below on each axis: a log scale needs none. */
  readonly nonPositive = computed(() => {
    const points = this.points();
    return {
      x: nonPositiveCount(points.map((p) => p.x)),
      y: nonPositiveCount(points.map((p) => p.y)),
      z: this.selection.is3d() ? nonPositiveCount(points.map((p) => p.z)) : 0,
    };
  });
  readonly logXChoice = computed(() => this.logChoice(this.selection.params.logx(), 'x'));
  readonly logYChoice = computed(() => this.logChoice(this.selection.params.logy(), 'y'));
  readonly logZChoice = computed(() =>
    this.selection.is3d()
      ? this.logChoice(this.selection.params.logz(), 'z')
      : { value: false, rejected: null },
  );
  readonly logX = linkedSignal<boolean>(() => this.logXChoice().value);
  readonly logY = linkedSignal<boolean>(() => this.logYChoice().value);
  readonly logZ = linkedSignal<boolean>(() => this.logZChoice().value);
  /** The log scales in force: switched on and possible for the values shown. */
  readonly logOn = computed(() => ({
    x: this.logX() && this.nonPositive().x === 0,
    y: this.logY() && this.nonPositive().y === 0,
    z: this.selection.is3d() && this.logZ() && this.nonPositive().z === 0,
  }));

  /** The points as the statistics see them: log10 of the values on a log axis, as plotted. */
  readonly plotted = computed<CorrelationPoint[]>(() => {
    const log = this.logOn();
    if (!log.x && !log.y && !log.z) {
      return this.points();
    }
    const t = (v: number, on: boolean) => (on ? Math.log10(v) : v);
    return this.points().map((p) => ({
      ...p,
      x: t(p.x, log.x),
      y: t(p.y, log.y),
      z: t(p.z, log.z),
    }));
  });

  // ---- Axes as drawn ----

  readonly xAxis = computed(() =>
    axisSpec(
      this.selection.xOption(),
      this.selection.xPeriod(),
      this.selection.xChange(),
      this.selection.xCombine.active(),
      this.xValues(),
    ),
  );
  readonly yAxis = computed(() =>
    axisSpec(
      this.selection.yOption(),
      this.selection.yPeriod(),
      this.selection.yChange(),
      this.selection.yCombine.active(),
      this.yValues(),
    ),
  );
  readonly zAxis = computed(() =>
    axisSpec(
      this.selection.zOption(),
      this.selection.zPeriod(),
      this.selection.zChange(),
      this.selection.zCombine.active(),
      this.zValues(),
    ),
  );

  /** A log scale asked for by the link: "1" when every value on the axis is above 0. */
  private logChoice(raw: string | undefined, axis: AxisKey): Choice<boolean> & { value: boolean } {
    if (!raw) {
      return { value: false, rejected: null };
    }
    return raw === ON && this.nonPositive()[axis] === 0
      ? { value: true, rejected: null }
      : { value: false, rejected: raw };
  }

  /**
   * One axis's values: as published in its period, or computed from A and B (ADR-0092), and either as the % change
   * from `change.from` (ADR-0030; a computed axis's change is of the computed values, B at its period nearest the
   * start).
   */
  private axisValues(
    index: ObservationIndex | undefined,
    option: IndicatorOption | undefined,
    period: string | undefined,
    change: ChangePeriods | null,
    combine: ActiveCombine | null = null,
    withIndex: ObservationIndex | undefined = undefined,
  ): AxisValues {
    const places = this.selection.placeIds();
    const splitOf =
      (ix: ObservationIndex | undefined, o: IndicatorOption | undefined) =>
      (p: string | undefined) =>
        splitCoverageGaps(
          ix && o && p && ix.datasetId === o.dataset.id && ix.holds(p)
            ? ix.valuesAt(o.indicator.id, p, places)
            : new Map(),
          ix,
          o?.dataset,
          o?.indicator.id,
          p,
        );
    const splitA = splitOf(index, option);
    const splitB = splitOf(withIndex, combine?.b);
    /** The axis's values at one of A's periods, with B's period set against it. */
    const at = (p: string | undefined, bPeriod: string | undefined) => {
      const a = splitA(p);
      if (!combine) {
        return { ...a, combined: null };
      }
      const b = splitB(bPeriod);
      const gaps = new Set([...a.gaps, ...b.gaps]);
      const result = combineValues(combine.op, a.measured, b.measured, gaps);
      return {
        measured: result.values,
        gaps,
        labels: [...new Set([...a.labels, ...b.labels])].sort(),
        combined: {
          a: a.measured,
          b: b.measured,
          missing: result.missing,
          zeroBase: result.zeroBase,
        },
      };
    };
    const end = at(period, combine?.bPeriod);
    if (!change) {
      return { ...end, change: null };
    }
    const start = at(change.from, combine?.bFrom ?? undefined);
    const gaps = new Set([...start.gaps, ...end.gaps]);
    const across = changesAcross(
      [
        { index, option, from: change.from, to: change.to },
        { index: withIndex, option: combine?.b, from: combine?.bFrom, to: combine?.bPeriod },
      ],
      change,
      start.measured,
      end.measured,
    );
    const changes = percentChanges(
      start.measured,
      end.measured,
      new Set([...gaps, ...across.places]),
    );
    return {
      measured: changes.values,
      gaps,
      labels: [...new Set([...start.labels, ...end.labels])].sort(),
      change: {
        ...change,
        start: start.measured,
        end: end.measured,
        missing: changes.missing,
        nonPositiveBase: changes.nonPositiveBase,
        broken: across.places.size,
        why: across.why,
      },
      combined: end.combined,
    };
  }
}

/**
 * How an axis is drawn: its label, unit and decimals (a % change in percent, with its periods in the label; a computed
 * axis with its formula, its result's unit and decimals for its values, ADR-0092).
 */
function axisSpec(
  option: IndicatorOption | undefined,
  period: string | undefined,
  change: ChangePeriods | null,
  combine: ActiveCombine | null,
  values: AxisValues,
): AxisSpec {
  const name = option?.indicator.name ?? '';
  if (combine && !change) {
    const parts = {
      op: combine.op,
      a: combine.a.indicator,
      b: combine.b.indicator,
      aPeriod: combine.aPeriod,
      bPeriod: combine.bPeriod,
    };
    return {
      label: combinedAxisLabel(parts, formatPeriod),
      unit: combinedUnit(combine.op, combine.a.indicator.unit),
      decimals: combinedDecimals(combine.op, combine.a.indicator.decimals, [
        ...values.measured.values(),
      ]),
    };
  }
  return change
    ? {
        label: changeLabel(name, formatPeriod(change.from), formatPeriod(change.to)),
        unit: 'percent',
        decimals: 1,
      }
    : {
        label: `${name} (${formatPeriod(period)})`,
        unit: option?.indicator.unit ?? '',
        decimals: option?.indicator.decimals ?? 0,
      };
}
