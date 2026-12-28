import { computed, inject, Injectable, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { forkJoin, map } from 'rxjs';
import { DataVersionError, dataVersionMessage } from '../../../core/data/contract-version';
import { LocatrixDataSource } from '../../../core/data/data-source.service';
import { EvidencePoint, weighEvidence } from '../../../shared/analytics/evidence';
import {
  definitionOf,
  EarlierFiles,
  earlierFilesOf,
  EarlierValues,
  evidenceContext,
  EvidenceSide,
  MadeOf,
} from '../../../shared/analytics/evidence-relations';
import { controlName } from '../../../shared/analytics/standouts-texts';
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
import {
  hasBetterSide,
  hasNeutralColours,
  isCategorical,
  isSensitive,
} from '../../../shared/indicators/indicator-traits';
import { POPULATION_CONCEPTS } from '../../../shared/indicators/indicator-concepts';
import { axisNoteLines } from './axis-notes';
import { ActiveCombine } from './correlation-combine';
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

const sameFiles = (a: EarlierFiles | null, b: EarlierFiles | null) =>
  a === b ||
  (!!a &&
    !!b &&
    (['x', 'y'] as const).every((k) => a[k].path === b[k].path && a[k].hash === b[k].hash));

/** What a computed axis (ADR-0092) is made of, for the evidence checks. */
function madeOf(c: ActiveCombine | null): { readonly madeOf?: MadeOf } {
  return c
    ? {
        madeOf: {
          a: c.a.ref,
          b: c.b.ref,
          perInhabitant:
            c.op !== 'minus' && POPULATION_CONCEPTS.some((p) => p === c.b.indicator.concept),
        },
      }
    : {};
}

/** The clear sentence for a file of another contract version; null for any other error. An error may wrap it. */
function versionProblemOf(error: unknown): string | null {
  const cause = error instanceof Error && error.cause !== undefined ? error.cause : error;
  return cause instanceof DataVersionError ? dataVersionMessage(cause) : null;
}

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
  private readonly dataSource = inject(LocatrixDataSource);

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
      // Above the trend is worse for crime too (ADR-0098); beside identity or civic data no side is.
      direction:
        hasBetterSide(yo.indicator) &&
        !hasNeutralColours(xo.indicator) &&
        !isCategorical(yo.indicator)
          ? yo.indicator.direction
          : undefined,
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

  // ---- How sure is this pattern? (ADR-0091, relations wave) ----

  /**
   * The level's relations context (controls, parents, population, register ratio, what is known of each indicator); null
   * when none is published. An error is kept: the reading then says that its checks could not be made.
   */
  readonly relations = rxResource({
    params: () => {
      const level = this.selection.chosenLevel();
      return this.selection.is3d() || !level
        ? undefined
        : { countryCode: this.geography.countryCode, level };
    },
    stream: ({ params }) => this.dataSource.relationsContext(params.countryCode, params.level),
  });

  /**
   * The two sides as the evidence reads them. None on the 3D tab, for two sources of one thing (identity line) and for
   * a categorical axis.
   */
  private readonly evidenceSides = computed(() => {
    const s = this.selection;
    const xo = s.xOption();
    const yo = s.yOption();
    if (
      s.is3d() ||
      this.examples.identity() ||
      !xo ||
      !yo ||
      isCategorical(xo.indicator) ||
      isCategorical(yo.indicator)
    ) {
      return null;
    }
    const x: EvidenceSide = {
      datasetId: xo.dataset.id,
      indicatorId: xo.indicator.id,
      period: s.xPeriod(),
      computed: !!s.xChange(),
      ...madeOf(s.xCombine.active()),
    };
    const y: EvidenceSide = {
      datasetId: yo.dataset.id,
      indicatorId: yo.indicator.id,
      period: s.yPeriod(),
      computed: !!s.yChange() || s.lagOn(),
      ...madeOf(s.yCombine.active()),
    };
    return { xo, yo, x, y };
  });

  /** The files of the two sides' earlier values, when the earlier check applies to them. */
  private readonly earlierFiles = computed(
    () => {
      const sides = this.evidenceSides();
      const context = valueOf(this.relations);
      return sides && context ? earlierFilesOf(context, sides.x, sides.y) : null;
    },
    { equal: sameFiles },
  );

  /** The earlier values of the two chosen sides only: one small file each. */
  private readonly earlierValues = rxResource({
    params: () => this.earlierFiles() ?? undefined,
    stream: ({ params }) =>
      forkJoin({
        x: this.dataSource.relationsEarlier(params.x),
        y: this.dataSource.relationsEarlier(params.y),
      }).pipe(map(({ x, y }): EarlierValues => ({ x: x.values, y: y.values }))),
  });

  /**
   * The evidence ladder of the 2D pattern: every check on the values as published (r as plotted), with the level's
   * relations context when there is one (otherwise its checks are n/a and the parents come from the geography). None
   * while a file it needs is loading.
   */
  readonly evidence = computed(() => {
    const s = this.selection;
    const sides = this.evidenceSides();
    if (!sides || this.relations.isLoading() || this.earlierValues.isLoading()) {
      return null;
    }
    const points = this.data.points();
    if (points.length === 0) {
      return null;
    }
    const { xo, yo, x, y } = sides;
    const artifact = valueOf(this.relations) ?? null;
    const context = artifact
      ? evidenceContext(artifact, x, y, valueOf(this.earlierValues) ?? null)
      : null;
    const parentOf = context ? null : this.parentOf(points.map((p) => p.id));
    const evidencePoints: EvidencePoint[] = points.map((p) => {
      if (context) {
        return context.point(p.id, p.x, p.y);
      }
      const parent = parentOf?.(p.id);
      return parent ? { id: p.id, x: p.x, y: p.y, parent } : { id: p.id, x: p.x, y: p.y };
    });
    const evidence = weighEvidence({
      points: evidencePoints,
      controlIds: context?.controlIds,
      controlsNotApplicable: context?.controlsNotApplicable,
      definition: context ? context.definition : definitionOf(x, y, undefined, undefined),
      perInhabitant: context?.perInhabitant,
      earlier: context?.earlier,
      earlierNotLoaded: context?.earlierNotLoaded,
      levelPlaces: context?.levelPlaces ?? s.places().length,
      missingPopulations: context?.missingPopulationsOf(new Set(points.map((p) => p.id))),
      sensitive: isSensitive(xo.indicator) || isSensitive(yo.indicator),
      log: { x: this.data.logOn().x, y: this.data.logOn().y },
    });
    const controlNames = Object.fromEntries(
      (artifact?.controls ?? []).map((c) => [
        c.id,
        this.catalog.indicatorOption(c.indicator)?.indicator.name ?? controlName(c.id),
      ]),
    );
    return {
      evidence,
      controlNames,
      xName: s.xChange() ? this.data.xAxis().label : xo.indicator.name,
      yName: s.yChange() ? this.data.yAxis().label : yo.indicator.name,
      /** The level has no relations file: controls, shared population, register and earlier checks could not run. */
      noRelations: !artifact && !this.relations.error(),
      /** It has one that could not be read: the same checks could not be made. */
      relationsNotLoaded: !!this.relations.error(),
      /** The earlier values of the pair could not be read: that check could not be made. */
      earlierNotLoaded: !!context?.earlierNotLoaded,
      /** Why, when the file is of a contract this app does not read. */
      versionProblem: versionProblemOf(this.relations.error() ?? this.earlierValues.error()),
    };
  });

  /** The parent of each place from the geography (when the level has no relations file). */
  private parentOf(ids: readonly string[]): ((id: string) => string | null) | null {
    const entity = (id: string) => this.geography.entity(id);
    const levels = this.catalog.country()?.levels.map((l) => l.id) ?? [];
    const parent = parentLevelOf(ids, entity, levels);
    return parent ? (id) => ancestorAt(id, entity, parent) : null;
  }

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
            values.change.broken,
            values.change.why,
          )
        : [],
    ),
  );
}
