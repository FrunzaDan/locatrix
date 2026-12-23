import { computed, inject, Injectable } from '@angular/core';
import { CatalogStore, IndicatorOption } from '../../../core/stores/catalog-store.service';
import { GeographyStore } from '../../../core/stores/geography-store.service';
import { GeoLevel } from '../../../interfaces/geography';
import { AxisSpec } from '../../../shared/charts/scatter-chart/scatter-chart.component';
import { downloadCsv, slug } from '../../../shared/export/export';
import { APP_CONFIG } from '../../../core/config/app-config.constants';
import {
  creditLines,
  credits,
  datasetCredit,
  dataDisclaimer,
} from '../../../core/data/download-credits';
import { formatPeriod } from '../../../core/i18n/format';
import { MIN_GROUP_SIZE } from '../../../shared/analytics/stats';
import { valueOf } from '../../../core/stores/resource-value';
import { PERCENT_CHANGE_FORMULA } from '../../../shared/analytics/computed-values';
import { brokenNote } from '../../../shared/analytics/value-view-change';
import { ImageFooter, TitleAxis, titleLabels } from '../../../shared/export/image-credits';
import { lagLabel, withinGroupsCsvNote } from './correlation-texts';
import { andList, AXIS_NAMES, AxisChange, AxisKey, AxisValues } from './correlation-model';
import { ActiveCombine } from './correlation-combine';
import { COMBINE_FORMULAS, combinedFormulaText } from './axis-combine';
import { CorrelationSelection } from './correlation-selection.service';
import { CorrelationData } from './correlation-data.service';
import { CorrelationReading } from './correlation-reading.service';
import { CorrelationChart } from './correlation-chart.service';

/**
 * The correlation panel's downloads: the CSV of the chart (values, computed inputs and their flags, statistics, notes
 * and credits), the footer under a downloaded image, and the closing notes of the residuals' CSV. Provided by
 * `lx-correlation-panel`.
 */
@Injectable()
export class CorrelationExport {
  private readonly catalog = inject(CatalogStore);
  private readonly geography = inject(GeographyStore);
  private readonly appName = inject(APP_CONFIG).appName;
  private readonly selection = inject(CorrelationSelection);
  private readonly data = inject(CorrelationData);
  private readonly reading = inject(CorrelationReading);
  private readonly chart = inject(CorrelationChart);

  /** What a downloaded image of the chart says under it (wave 11, agent E; owner, question 6). */
  readonly imageFooter = computed<ImageFooter | null>(() => {
    if (this.data.points().length === 0) {
      return null;
    }
    const s = this.selection;
    const is3d = s.is3d();
    const noun = s.levelNoun();
    const axes: { key: AxisKey; option: IndicatorOption | undefined; values: AxisValues }[] = [
      { key: 'x', option: s.xOption(), values: this.data.xValues() },
      { key: 'y', option: s.yOption(), values: this.data.yValues() },
      ...(is3d ? [{ key: 'z' as const, option: s.zOption(), values: this.data.zValues() }] : []),
    ];
    const changed = [
      ...axes.flatMap(({ key }) => this.combineNotes(key)),
      ...axes.flatMap(({ key, option, values }) =>
        option && values.change ? [this.computedCsvNote(key, option, values.change)] : [],
      ),
    ];
    const titleAxis = (
      axis: AxisSpec,
      option: IndicatorOption | undefined,
      period: string | undefined,
      change: unknown,
    ): TitleAxis => ({
      label: axis.label,
      name: option?.indicator.name ?? '',
      period: change || period === undefined ? null : formatPeriod(period),
    });
    const titled = titleLabels([
      titleAxis(this.data.xAxis(), s.xOption(), s.xPeriod(), s.xChange()),
      titleAxis(this.data.yAxis(), s.yOption(), s.yPeriod(), s.yChange()),
      ...(is3d ? [titleAxis(this.data.zAxis(), s.zOption(), s.zPeriod(), s.zChange())] : []),
    ]);
    const [x, y, z] = titled.labels;
    const shared = titled.period;
    return {
      title:
        shared !== null
          ? is3d
            ? $localize`:Title in the footer of a downloaded 3D correlation chart whose three indicators share one period, said once; then the level such as county@@exports.image.correlation3dTitleShared:${x}:x: against ${y}:y: and ${z}:z: (${shared}:period:), by ${noun}:level:`
            : $localize`:Title in the footer of a downloaded correlation chart whose two indicators share one period, said once; then the level such as county@@exports.image.correlationTitleShared:${x}:x: against ${y}:y: (${shared}:period:), by ${noun}:level:`
          : is3d
            ? $localize`:Title in the footer of a downloaded 3D correlation chart; three indicators with their periods, then the level such as county@@exports.image.correlation3dTitle:${x}:x: against ${y}:y: and ${z}:z:, by ${noun}:level:`
            : $localize`:Title in the footer of a downloaded correlation chart; two indicators with their periods, then the level such as county@@exports.image.correlationTitle:${x}:x: against ${y}:y:, by ${noun}:level:`,
      computed: changed.length > 0,
      notes: changed,
      // The 3D chart writes its axis names under the canvas (ADR-0081), so the image says which axis is which.
      caveats: [
        ...(is3d ? [axisKey3d(this.data.xAxis(), this.data.yAxis(), this.data.zAxis())] : []),
        ...this.reading.axisNotes(),
      ],
      attributions: [
        ...new Set(
          this.data
            .sources()
            .map((src) => src.attribution)
            .filter((a) => !!a),
        ),
      ],
      disclaimer: dataDisclaimer(this.appName),
    };
  });

  /** The residual CSV's closing lines: the axes' notes, computed values and the credits of X and Y. */
  readonly residualCsvNotes = computed(() => {
    const axes = [
      ['x', this.selection.xOption(), this.data.xValues()],
      ['y', this.selection.yOption(), this.data.yValues()],
    ] as const;
    return [
      ...this.reading.axisNotes(),
      ...axes.flatMap(([key]) => this.combineNotes(key)),
      ...axes.flatMap(([key, option, values]) =>
        option && values.change ? [this.computedCsvNote(key, option, values.change)] : [],
      ),
      ...this.creditNotes(axes.flatMap(([key]) => this.creditedOptions(key))),
    ];
  });

  /** Downloads the chart's places as CSV, with the statistics, notes and credits as closing lines. */
  exportCsv(): void {
    const s = this.selection;
    const d = this.data;
    const c = this.reading.correlation();
    const is3d = s.is3d();
    const points = d.points();
    const axes = (
      [
        ['x', s.xOption(), d.xValues(), d.xAxis(), valueOf(d.xIndex)],
        ['y', s.yOption(), d.yValues(), d.yAxis(), valueOf(d.yIndex)],
        ...(is3d ? [['z', s.zOption(), d.zValues(), d.zAxis(), valueOf(d.zIndex)] as const] : []),
      ] as const
    ).map(([key, option, values, spec, index]) => ({ key, option, values, spec, index }));
    const size = this.chart.sizeKey();
    const sizeOption = d.sizeOption();
    const sizeValues = d.sizeValues();
    // A computed axis brings the two published values it comes from and their flags (ADR-0030).
    const combines = axes.map((a) => ({
      key: a.key,
      c: s.axisCombine(a.key).active(),
      values: a.values,
    }));
    const header = [
      'geo_id',
      s.levelNoun() || 'name',
      ...axes.map((a) => `${a.spec.label} [${a.spec.unit}]`),
      // A computed axis brings A's and B's published values at its period (ADR-0092).
      ...combines.flatMap(({ c }) =>
        c
          ? [
              `${c.a.indicator.name} (${formatPeriod(c.aPeriod)}) [${c.a.indicator.unit}]`,
              `${c.b.indicator.name} (${formatPeriod(c.bPeriod)}) [${c.b.indicator.unit}]`,
            ]
          : [],
      ),
      ...axes.flatMap((a) =>
        a.option && a.values.change
          ? [
              `${a.option.indicator.name} (${formatPeriod(a.values.change.from)}) [${a.option.indicator.unit}]`,
              `${a.option.indicator.name} (${formatPeriod(a.values.change.to)}) [${a.option.indicator.unit}]`,
              `${a.key}_input_flags`,
            ]
          : [],
      ),
      ...(size && sizeOption ? [`${size.name} [${sizeOption.indicator.unit}]`] : []),
    ];
    const rows: (string | number | null)[][] = points.map((p) => [
      p.id,
      this.geography.name(p.id),
      ...axes.map((a) => p[a.key]),
      ...combines.flatMap(({ c, values }) =>
        c && values.combined
          ? [values.combined.a.get(p.id) ?? null, values.combined.b.get(p.id) ?? null]
          : [],
      ),
      ...axes.flatMap((a) =>
        a.option && a.values.change
          ? [
              a.values.change.start.get(p.id) ?? null,
              a.values.change.end.get(p.id) ?? null,
              this.chart.changeFlagsOf(p.id, a.option, a.values.change, a.index),
            ]
          : [],
      ),
      ...(size ? [sizeValues.get(p.id) ?? null] : []),
    ]);
    const reading = this.reading.reading();
    const three = this.reading.threeWay();
    const within = this.reading.withinGroups();
    // Machine numbers (as in the columns); the words follow the page language.
    const undefinedText = $localize`:CSV note; a statistic that cannot be computed@@data.correlationPanel.csv.undefined:undefined`;
    const machine = (value: number | null) => (value === null ? undefinedText : value.toFixed(4));
    const r = c ? c.r.toFixed(4) : undefinedText;
    const n = points.length;
    const noun = s.levelNoun();
    const log = d.logOn();
    const logAxes = (['x', 'y', 'z'] as const).filter((k) => log[k]).map((k) => AXIS_NAMES[k]);
    const notes = [
      $localize`:CSV note with r, the number of places and their level such as county@@data.correlationPanel.csv.pearson:Pearson r = ${r}:r:; n = ${n}:n:; places: by ${noun}:level:`,
      ...this.reading.axisNotes(),
      ...axes.flatMap((a) => this.combineNotes(a.key)),
      ...axes.flatMap((a) =>
        a.option && a.values.change ? [this.computedCsvNote(a.key, a.option, a.values.change)] : [],
      ),
      ...(logAxes.length > 0
        ? [
            $localize`:CSV note when an axis has a log scale; axes such as X, or X and Y@@data.correlationPanel.csv.log:Log scale on ${andList(logAxes)}:axes:: r, R², the trend line and the reading are computed on log10 of those values, as plotted; the columns keep the values.`,
          ]
        : []),
      ...(s.lagOn()
        ? [
            $localize`:CSV note with the lag between the periods of X and Y@@data.correlationPanel.csv.lag:Lag: Y's period = X's period ${lagLabel(s.lagShift() ?? 0)}:lag:`,
            ...this.reading
              .lagTable()
              .map(
                (row) =>
                  `k = ${row.k}; ${row.period}; n = ${row.n}; r = ${machine(row.r)}; rho = ${machine(row.rho)}`,
              ),
          ]
        : []),
      ...(size
        ? [
            $localize`:CSV note on the dot size; name such as Population (2024)@@data.correlationPanel.csv.size:Dot size: area proportional to ${size.name}:indicator:; places without a value: ${size.unsized}:n:`,
          ]
        : []),
      ...(reading
        ? [
            $localize`:CSV note with Spearman's rho@@data.correlationPanel.csv.spearman:Spearman rho = ${machine(reading.rho)}:rho:`,
            $localize`:CSV note with the equation of the trend line@@data.correlationPanel.csv.trend:Trend line (least squares): Y = ${reading.fit.intercept.toPrecision(6)}:intercept: + ${reading.fit.slope.toPrecision(6)}:slope: × X`,
          ]
        : []),
      ...(three
        ? [
            `r(X,Z) = ${three.rxz.toFixed(4)}; r(Y,Z) = ${three.ryz.toFixed(4)}`,
            $localize`:CSV note with the partial correlation@@data.correlationPanel.csv.partial:Partial r(X,Y | Z) = ${machine(three.partial)}:partial:`,
            $localize`:CSV note with R squared of Y on X and on X and Z@@data.correlationPanel.csv.rSquared:R² of Y on X = ${three.rSquaredX.toFixed(4)}:x:; on X and Z = ${machine(three.rSquaredXZ)}:xz:`,
          ]
        : []),
      ...(within
        ? [
            withinGroupsCsvNote(within.same, within.groups, MIN_GROUP_SIZE),
            ...within.byGroup.map(
              (g) =>
                `${this.geography.entity(g.group)?.name ?? g.group} (${g.group}): n = ${g.n}; r = ${g.r.toFixed(4)}`,
            ),
          ]
        : []),
      ...this.creditNotes([
        ...axes.flatMap((a) => this.creditedOptions(a.key)),
        ...(size && sizeOption ? [sizeOption] : []),
      ]),
    ];
    const suffix = (option: IndicatorOption | undefined, values: AxisValues) =>
      `${option?.indicator.id}${values.change ? '-change' : ''}`.replaceAll('~', '-');
    downloadCsv(
      `${slug(`${suffix(s.xOption(), d.xValues())}-vs-${suffix(s.yOption(), d.yValues())}${is3d ? `-by-${suffix(s.zOption(), d.zValues())}` : ''}`)}.csv`,
      header,
      rows,
      notes,
    );
  }

  /** The published indicators an axis shows: its own, and B of a computed axis (ADR-0092), for the credits. */
  private creditedOptions(key: AxisKey): (IndicatorOption | undefined)[] {
    const c = this.selection.axisCombine(key).active();
    return [this.selection.axisBase(key), ...(c ? [c.b] : [])];
  }

  /**
   * The CSV and image notes of a computed axis (ADR-0092): its inputs, periods and formula, and the places left out;
   * none for an axis that shows one indicator.
   */
  private combineNotes(key: AxisKey): string[] {
    const s = this.selection;
    if (key === 'z' && !s.is3d()) {
      return [];
    }
    const c: ActiveCombine | null = s.axisCombine(key).active();
    const values =
      key === 'x' ? this.data.xValues() : key === 'y' ? this.data.yValues() : this.data.zValues();
    if (!c || !values.combined) {
      return [];
    }
    const axis = AXIS_NAMES[key];
    const formula = combinedFormulaText(
      { op: c.op, a: c.a.indicator, b: c.b.indicator, aPeriod: c.aPeriod, bPeriod: c.bPeriod },
      formatPeriod,
    );
    const symbols = COMBINE_FORMULAS[c.op];
    const aKey = c.a.key;
    const bKey = c.b.key;
    const missing = values.combined.missing;
    const zero = values.combined.zeroBase;
    return [
      $localize`:CSV and image note on a correlation axis computed from two indicators (ADR-0092); keys are dataset/indicator; symbols such as A ÷ B@@axisMaths.csv.combined:${axis}:axis: axis: ${formula}:formula: (${symbols}:symbols:; A = ${aKey}:a:, B = ${bKey}:b:); left out: ${missing}:missing: places with only one of the two values, ${zero}:zero: places where B is 0`,
    ];
  }

  /** Every option's sources and licences (a dataset's own one, e.g. ODbL, included) at the level, once each. */
  private creditNotes(list: readonly (IndicatorOption | undefined)[]): string[] {
    const level = this.selection.chosenLevel();
    const options = list.filter(
      (o, i, all) => !o || all.findIndex((other) => other?.key === o.key) === i,
    );
    const parts = options.map((o) =>
      o
        ? datasetCredit(o.dataset, this.catalog.sources(o.dataset.sourceIds), {
            appName: this.appName,
            indicatorIds: [o.indicator.id],
            levels: level ? [level] : undefined,
            levelName: (l: GeoLevel) => this.selection.levelName(l),
          })
        : null,
    );
    return creditLines(credits(parts, this.appName));
  }

  /** The CSV note of a computed % change: inputs, formula, periods and the places left out (ADR-0030). */
  private computedCsvNote(axis: AxisKey, option: IndicatorOption, change: AxisChange): string {
    const name = AXIS_NAMES[axis];
    const indicator = option.indicator.name;
    const key = option.key;
    const missing = change.missing;
    const base = change.nonPositiveBase;
    const note = $localize`:CSV note on an axis showing a % change computed by Clar (ADR-0030); key is dataset/indicator, formula is (b − a) / a × 100@@data.correlationPanel.csv.computed:${name}:axis: axis: computed by Clar from published values, not published by the source: % change of ${indicator}:indicator: (${key}:key:) from ${change.from}:from: (a) to ${change.to}:to: (b) = ${PERCENT_CHANGE_FORMULA}:formula:; left out: ${missing}:missing: places with a value in only one period, ${base}:base: places with a ${change.from}:from: value of 0 or below`;
    return change.why ? `${note}. ${brokenNote(change.broken, change.why)}` : note;
  }
}

/** The 3D chart's axis key as one footer line: "Across: X · Up: Y · Depth: Z". */
function axisKey3d(x: AxisSpec, y: AxisSpec, z: AxisSpec): string {
  const across = x.label;
  const up = y.label;
  const depth = z.label;
  return $localize`:Footer line of a downloaded 3D correlation chart naming the indicator on each axis@@exports.image.correlation3dAxes:Across: ${across}:across: · Up: ${up}:up: · Depth: ${depth}:depth:`;
}
