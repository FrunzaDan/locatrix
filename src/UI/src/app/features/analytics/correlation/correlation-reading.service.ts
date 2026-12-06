import { computed, inject, Injectable, signal } from '@angular/core';
import { CatalogStore, IndicatorOption } from '../../../core/stores/catalog-store.service';
import { GeographyStore } from '../../../core/stores/geography-store.service';
import { MIN_GROUP_SIZE, pearson } from '../../../shared/analytics/stats';
import { mergeGaps, splitCoverageGaps } from '../../../shared/analytics/coverage-gaps';
import { AxisSpec } from '../../../shared/charts/scatter-chart/scatter-chart.component';
import { lowerFirst } from '../../../core/i18n/text';
import { formatPeriod } from '../../../core/i18n/format';
import {
  readAgreement,
  readCorrelation,
  readThreeWay,
  readWithinGroups,
} from './correlation-reading';
import { ancestorAt, parentLevelOf } from '../place-groups';
import { isCategorical, isSensitive } from '../../../shared/indicators/indicator-traits';
import { axisNoteLines } from './axis-notes';
import { valueOf } from '../../../core/stores/resource-value';
import { isYear, lagRows } from './correlation-options';
import {
  agreementSentences,
  changeExclusions,
  computedSentence,
  gapsText,
  lagLabel,
  logSentence,
  orList,
  quoted,
  readingSentences,
  strength,
  threeWaySentences,
  withinGroupsSentence,
  withinGroupsValue,
} from './correlation-texts';
import { andList, AXIS_NAMES } from './correlation-model';
import { CorrelationSelection } from './correlation-selection.service';
import { CorrelationData } from './correlation-data.service';
import { CorrelationExamples } from './correlation-examples.service';

/**
 * What the correlation panel reads from its points: r and the reading (utils/correlation-reading.ts: trend, R², ρ,
 * influential place, outliers), the three-way reading (3D), the paradox check inside parent places (wave 19), what the
 * "Above or below the trend" section needs, r by lag, and the caveats (coverage gaps, axis notes, % change
 * exclusions). Provided by `lx-correlation-panel`.
 */
@Injectable()
export class CorrelationReading {
  private readonly catalog = inject(CatalogStore);
  private readonly geography = inject(GeographyStore);
  private readonly selection = inject(CorrelationSelection);
  private readonly data = inject(CorrelationData);
  private readonly examples = inject(CorrelationExamples);

  readonly correlation = computed(() => {
    const points = this.data.plotted();
    return pearson(
      points.map((p) => p.x),
      points.map((p) => p.y),
    );
  });
  /** What the scatter shows beyond r, computed from its points as plotted (utils/correlation-reading.ts). */
  readonly reading = computed(() =>
    readCorrelation(this.data.plotted(), { logX: this.data.logOn().x, logY: this.data.logOn().y }),
  );
  /** Places named on the chart: those far from the trend and the one that moves r most. */
  readonly labelledIds = computed(() => {
    const r = this.reading();
    return r
      ? [...r.above, ...r.below, ...(r.influential ? [r.influential.point] : [])].map((p) => p.id)
      : [];
  });

  // ---- Paradox check and "above or below the trend" (wave 19, agent R) ----

  /**
   * r inside each parent place (the municipalities of each county), from the points as plotted: the level of the
   * places' parents comes from the geography, never from a level id. None for a two-source chart.
   */
  readonly withinGroups = computed(() => {
    const points = this.data.plotted();
    if (this.examples.identity() || points.length < MIN_GROUP_SIZE) {
      return null;
    }
    const entity = (id: string) => this.geography.entity(id);
    const levels = this.catalog.country()?.levels.map((l) => l.id) ?? [];
    const parent = parentLevelOf(
      points.map((p) => p.id),
      entity,
      levels,
    );
    if (!parent) {
      return null;
    }
    const reading = readWithinGroups(points, (id) => ancestorAt(id, entity, parent));
    return reading ? { ...reading, level: parent } : null;
  });
  /** The chip "Same sign in 18 of 21 counties". */
  readonly withinChip = computed(() => {
    const w = this.withinGroups();
    return w ? withinGroupsValue(w.same, this.catalog.levelCount(w.level, w.groups)) : null;
  });
  /** The one reading sentence, only when most parent places have the opposite sign. */
  private readonly withinLines = computed(() => {
    const w = this.withinGroups();
    return w?.reversed
      ? [
          withinGroupsSentence(
            w.opposite,
            lowerFirst(this.catalog.levelPlural(w.level)),
            this.catalog.levelCount(w.level, w.groups),
          ),
        ]
      : [];
  });

  /** "Above or below the trend" is open: kept while the next case loads (the section is then re-created). */
  readonly residualsOpen = signal(false);
  /** What the "Above or below the trend" section needs (2D, a trend line, not two sources); null otherwise. */
  readonly residualView = computed(() => {
    const reading = this.reading();
    const level = this.selection.chosenLevel();
    const xo = this.selection.xOption();
    const yo = this.selection.yOption();
    if (this.selection.is3d() || this.examples.identity() || !reading || !level || !xo || !yo) {
      return null;
    }
    const sensitive = isSensitive(xo.indicator) || isSensitive(yo.indicator);
    return {
      points: this.data.points(),
      fit: reading.fit,
      logX: this.data.logOn().x,
      logY: this.data.logOn().y,
      direction: sensitive || isCategorical(yo.indicator) ? undefined : yo.indicator.direction,
      sensitive,
      named: [...reading.above, ...reading.below].map((p) => p.id),
      level,
      datasets: [xo.dataset, yo.dataset],
    };
  });

  // ---- The reading in sentences ----

  /** Sentences that come before the reading: what is computed (ADR-0030) and what a log scale changes. */
  private readonly preface = computed(() => {
    const s = this.selection;
    const lines = (
      [
        ['x', s.xOption(), s.xChange()],
        ['y', s.yOption(), s.yChange()],
        ['z', s.zOption(), s.zChange()],
      ] as const
    ).flatMap(([key, option, change]) =>
      option && change
        ? [
            computedSentence(
              AXIS_NAMES[key],
              option.indicator.name,
              formatPeriod(change.from),
              formatPeriod(change.to),
            ),
          ]
        : [],
    );
    const log = this.data.logOn();
    const logAxes = (['x', 'y', 'z'] as const).filter((k) => log[k]).map((k) => AXIS_NAMES[k]);
    return logAxes.length > 0 ? [...lines, logSentence(andList(logAxes))] : lines;
  });
  /** The reading in sentences, each built only from the values shown. */
  readonly readingLines = computed(() => {
    const s = this.selection;
    const r = this.reading();
    const xa = this.data.xAxis();
    const ya = this.data.yAxis();
    const xo = s.xOption();
    const yo = s.yOption();
    const agreement = this.examples.identity() ? readAgreement(this.data.points()) : null;
    if (agreement && xo && yo) {
      return [
        ...this.preface(),
        ...agreementSentences(agreement, {
          xName: xo.indicator.name,
          yName: yo.indicator.name,
          xPeriod: formatPeriod(s.xPeriod() ?? ''),
          yPeriod: formatPeriod(s.yPeriod() ?? ''),
        }),
      ];
    }
    return [
      ...this.preface(),
      ...(r && xo && yo
        ? readingSentences(r, {
            xName: s.xChange() ? xa.label : xo.indicator.name,
            yName: s.yChange() ? ya.label : yo.indicator.name,
            xUnit: xa.unit,
            yUnit: ya.unit,
            yDecimals: ya.decimals,
          })
        : []),
      ...this.withinLines(),
    ];
  });
  /** The three-way reading (3D): partial correlation of X and Y with Z held fixed, R² of Y on X and on X and Z. */
  readonly threeWay = computed(() =>
    this.selection.is3d() ? readThreeWay(this.data.plotted()) : null,
  );
  readonly threeWayLines = computed(() => {
    const s = this.selection;
    const t = this.threeWay();
    const name = (option: IndicatorOption | undefined, change: unknown, spec: AxisSpec) =>
      change ? spec.label : (option?.indicator.name ?? '');
    return [
      ...this.preface(),
      ...(t && s.xOption() && s.yOption() && s.zOption()
        ? threeWaySentences(
            t,
            name(s.xOption(), s.xChange(), this.data.xAxis()),
            name(s.yOption(), s.yChange(), this.data.yAxis()),
            name(s.zOption(), s.zChange(), this.data.zAxis()),
          )
        : []),
      ...this.withinLines(),
    ];
  });
  readonly strengthLabel = computed(() => {
    const c = this.correlation();
    return c ? strength(c.r) : '';
  });
  /** Both axes show totals as published (a % change is not a total). */
  readonly bothTotals = computed(
    () =>
      !this.selection.xChange() &&
      !this.selection.yChange() &&
      this.selection.xOption()?.indicator.aggregation === 'sum' &&
      this.selection.yOption()?.indicator.aggregation === 'sum',
  );

  /** r and ρ for every feasible lag, on the values as plotted (2D, while a lag is set). */
  readonly lagTable = computed(() => {
    const s = this.selection;
    const xp = s.xPeriod();
    const yi = valueOf(this.data.yIndex);
    const yo = s.yOption();
    if (!s.lagOn() || !isYear(xp) || !yi || !yo || yi.datasetId !== yo.dataset.id) {
      return [];
    }
    const log = this.data.logOn();
    const yAt = (period: string) =>
      yi.holds(period)
        ? splitCoverageGaps(
            yi.valuesAt(yo.indicator.id, period, s.placeIds()),
            yi,
            yo.dataset,
            yo.indicator.id,
            period,
          ).measured
        : new Map<string, number>();
    return lagRows(this.data.xValues().measured, yAt, xp, s.lagList(), (x, y) => [
      log.x ? Math.log10(x) : x,
      log.y ? Math.log10(y) : y,
    ]).map((row) => ({
      ...row,
      label: lagLabel(row.k),
      periodLabel: formatPeriod(row.period),
      chosen: row.k === s.lagShift(),
    }));
  });

  // ---- Caveats ----

  /** How many places with every value were left out because one is a coverage gap, and the gap flags' labels. */
  readonly gapsLeftOut = computed(() => {
    const splits = this.selection.is3d()
      ? [this.data.xValues(), this.data.yValues(), this.data.zValues()]
      : [this.data.xValues(), this.data.yValues()];
    const merged = mergeGaps(...splits);
    const has = (s: (typeof splits)[number], id: string) => s.measured.has(id) || s.gaps.has(id);
    const count = [...merged.gaps].filter((id) => splits.every((s) => has(s, id))).length;
    return count > 0 ? { count, text: gapsText(count, orList(merged.labels.map(quoted))) } : null;
  });

  /**
   * The notes of the axes' indicators (modelled, sensitive, money basis, justice and programme-money cautions), each once
   * with its axes: on the screen, in the CSV and under the PNG alike.
   */
  readonly axisNotes = computed(() =>
    axisNoteLines(
      [
        { name: AXIS_NAMES.x, indicator: this.selection.xOption()?.indicator },
        { name: AXIS_NAMES.y, indicator: this.selection.yOption()?.indicator },
        ...(this.selection.is3d()
          ? [{ name: AXIS_NAMES.z, indicator: this.selection.zOption()?.indicator }]
          : []),
      ],
      andList,
    ),
  );

  /** The places left out of each computed % change, and why. */
  readonly changeCaveats = computed(() =>
    (
      [
        [this.selection.xOption(), this.selection.xChange(), this.data.xValues()],
        [this.selection.yOption(), this.selection.yChange(), this.data.yValues()],
        [this.selection.zOption(), this.selection.zChange(), this.data.zValues()],
      ] as const
    ).flatMap(([option, change, values]) =>
      option && change && values.change
        ? changeExclusions(
            option.indicator.name,
            formatPeriod(change.from),
            values.change.missing,
            values.change.nonPositiveBase,
          )
        : [],
    ),
  );
}
