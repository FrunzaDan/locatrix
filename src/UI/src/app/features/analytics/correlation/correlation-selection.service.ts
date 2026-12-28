import { computed, inject, Injectable, linkedSignal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { CatalogStore, IndicatorOption } from '../../../core/stores/catalog-store.service';
import { GeographyStore } from '../../../core/stores/geography-store.service';
import { ObservationStore } from '../../../shared/analytics/observation-store.service';
import { idsByLevel, levelsWithValues, mapLevels } from '../../../shared/map/map-levels';
import { IndicatorDefinition, parseIndicatorKey } from '../../../interfaces/catalog';
import { GeoLevel } from '../../../interfaces/geography';
import { lowerFirst } from '../../../core/i18n/text';
import { formatNumber } from '../../../core/i18n/format';
import { IndicatorRef } from '../../../interfaces/catalog';
import {
  featuredFirst,
  filterGroups,
  groupIndicators,
} from '../../../shared/indicators/indicator-groups';
import {
  isAxisCandidate,
  isForbiddenPair,
  mayCombine,
} from '../../../shared/indicators/indicator-traits';
import { valueOf } from '../../../core/stores/resource-value';
import { DatasetOutline } from '../../../shared/analytics/dataset-outline';
import { feasibleLags, isYear, MAX_LAG, resolveLag, shiftYear } from './correlation-options';
import { Choice, parseLag, resolveChoice } from '../analytics-url-state';
import { axisPeriod, axisPeriods } from './axis-periods';
import { lagLabel, orList } from './correlation-texts';
import { AxisKey, changeOf, CorrelationParams, MIN_PLACES } from './correlation-model';
import { AxisCombineState } from './correlation-combine';
import { AxisOp, combinedFormulaText, combinedIndicator } from './axis-combine';
import { populationIndicator } from './correlation-options';
import { formatPeriod } from '../../../core/i18n/format';

/**
 * What the correlation panel shows, resolved from its query parameters against the catalog: the indicator of each
 * axis, the level of places, each axis's period and the start of its % change (ADR-0030), a second indicator each axis
 * may be computed with (ADR-0092), and the lag (2D). Each
 * choice keeps what the link asked for when it is offered, else falls back to a default and records what it rejected
 * (for the panel's notices). Provided by `lx-correlation-panel`, which connects its inputs first.
 */
@Injectable()
export class CorrelationSelection {
  private readonly catalog = inject(CatalogStore);
  private readonly geography = inject(GeographyStore);
  private readonly observations = inject(ObservationStore);
  private inputs: CorrelationParams | null = null;

  /** Called once by the panel, before anything is read: its inputs become the query this state resolves. */
  connect(params: CorrelationParams): void {
    this.inputs = params;
  }

  /** The panel's query parameters. */
  get params(): CorrelationParams {
    if (!this.inputs) {
      throw new Error('CorrelationSelection was read before the panel connected its inputs.');
    }
    return this.inputs;
  }

  readonly is3d = computed(() => this.params.mode() === '3d');

  /**
   * Levels whose places can be correlated: every catalog level with at least {@link MIN_PLACES} places, coarse first.
   * A scatter needs no map, so a level without boundaries counts too.
   */
  readonly comparableLevels = computed<readonly GeoLevel[]>(() => {
    const counts = new Map<GeoLevel, number>();
    for (const e of this.geography.entities()) {
      counts.set(e.level, (counts.get(e.level) ?? 0) + 1);
    }
    return (this.catalog.country()?.levels ?? [])
      .map((l) => l.id)
      .filter((l) => (counts.get(l) ?? 0) >= MIN_PLACES);
  });
  /** Indicators of the datasets published at one of those levels. */
  private readonly groups = computed(() =>
    groupIndicators(
      // Categorical values are codes, never an axis (ADR-0048).
      this.catalog.indicatorOptions().filter((o) => isAxisCandidate(o.indicator)),
      this.comparableLevels(),
    ),
  );
  private readonly keys = computed(() => this.groups().flatMap((g) => g.items.map((i) => i.value)));
  /** The indicator of a key, for the pairing rule. */
  private traitsOf(key: string | null): IndicatorDefinition | undefined {
    return this.catalog.indicatorOption(parseIndicatorKey(key ?? ''))?.indicator;
  }
  /** Y's choices: never a civic indicator against a justice one, either way (ADR-0048). */
  private readonly yKeys = computed(() => {
    const x = this.traitsOf(this.xKey());
    return this.keys().filter((k) => !isForbiddenPair(x, this.traitsOf(k)));
  });
  /** Z's choices: none that would pair justice with civic data with X or Y (ADR-0048). */
  private readonly zKeys = computed(() => {
    const x = this.traitsOf(this.xKey());
    const y = this.traitsOf(this.yKey());
    return this.keys().filter((k) => mayCombine([x, y, this.traitsOf(k)]));
  });
  /** Each axis's picker groups: X every axis indicator, Y and Z only the ones that may go with the others. */
  readonly axisGroups = computed(() => {
    const y = new Set(this.yKeys());
    const z = new Set(this.zKeys());
    return {
      x: this.groups(),
      y: filterGroups(this.groups(), (k) => y.has(k)),
      z: filterGroups(this.groups(), (k) => z.has(k)),
    };
  });

  /** The requested X if it is offered, else the first indicator that may be ranked (ADR-0048). */
  readonly xChoice = computed(() =>
    resolveChoice(this.params.x(), this.keys(), this.byRank(this.keys())[0] ?? null),
  );
  /**
   * Keys with the country's featured indicators first, then those that may be ranked, so a default axis is never a
   * sensitive one when another exists, and the first view reads the small national files of the headline indicators.
   */
  private byRank(keys: readonly string[]): string[] {
    return featuredFirst(keys, this.featuredRefs(), (k) =>
      this.catalog.indicatorOption(parseIndicatorKey(k)),
    );
  }
  /** The catalog's featured indicators (KPIs, then rankings) in their order; none where no content is published. */
  private readonly featuredRefs = computed(() => {
    const f = this.catalog.featured();
    return [...(f?.kpis ?? []), ...(f?.rankings ?? [])];
  });
  readonly xKey = linkedSignal<string | null>(() => this.xChoice().value);
  /**
   * Defaults to an indicator from a different dataset than X that shares a level with it, so the first view is a
   * cross-dataset question.
   */
  readonly yChoice = computed(() => {
    const x = this.catalog.indicatorOption(parseIndicatorKey(this.xKey() ?? ''));
    const levels = this.comparableLevels().filter((l) => x?.dataset.geoLevels.includes(l));
    const dataset = (k: string) => this.catalog.indicatorOption(parseIndicatorKey(k))?.dataset;
    const shares = (k: string) => levels.some((l) => dataset(k)?.geoLevels.includes(l));
    const keys = this.yKeys();
    const ordered = this.byRank(keys);
    const fallback =
      ordered.find((k) => dataset(k)?.id !== x?.dataset.id && shares(k)) ??
      ordered.find((k) => k !== this.xKey() && shares(k)) ??
      ordered.find((k) => k !== this.xKey()) ??
      null;
    return resolveChoice(this.params.y(), keys, fallback);
  });
  readonly yKey = linkedSignal<string | null>(() => this.yChoice().value);
  /**
   * The third indicator (3D only): defaults to one from a third dataset that shares a level with X and Y, so the first
   * view asks a three-way question.
   */
  readonly zChoice = computed<Choice<string>>(() => {
    if (!this.is3d()) {
      return { value: null, rejected: null };
    }
    const dataset = (k: string | null) =>
      this.catalog.indicatorOption(parseIndicatorKey(k ?? ''))?.dataset;
    const x = dataset(this.xKey());
    const y = dataset(this.yKey());
    const levels = this.comparableLevels().filter(
      (l) => x?.geoLevels.includes(l) && y?.geoLevels.includes(l),
    );
    const shares = (k: string) => levels.some((l) => dataset(k)?.geoLevels.includes(l));
    const keys = this.zKeys();
    const ordered = this.byRank(keys);
    const fallback =
      ordered.find((k) => dataset(k)?.id !== x?.id && dataset(k)?.id !== y?.id && shares(k)) ??
      ordered.find((k) => k !== this.xKey() && k !== this.yKey() && shares(k)) ??
      null;
    return resolveChoice(this.params.z(), keys, fallback);
  });
  readonly zKey = linkedSignal<string | null>(() => this.zChoice().value);

  /** Each axis's own indicator (A) as published: its periods and observations are read through it. */
  readonly xBase = computed(() =>
    this.catalog.indicatorOption(parseIndicatorKey(this.xKey() ?? '')),
  );
  readonly yBase = computed(() =>
    this.catalog.indicatorOption(parseIndicatorKey(this.yKey() ?? '')),
  );
  readonly zBase = computed(() =>
    this.is3d() ? this.catalog.indicatorOption(parseIndicatorKey(this.zKey() ?? '')) : undefined,
  );

  /** The indicator on one axis as published (its sources and dataset link are shown under its picker). */
  axisBase(key: AxisKey): IndicatorOption | undefined {
    return key === 'x' ? this.xBase() : key === 'y' ? this.yBase() : this.zBase();
  }

  // ---- Computed axes (ADR-0092) ----

  /** Each axis's "Combine with another indicator…": operation, B and B's period. */
  readonly xCombine = this.combineState('x');
  readonly yCombine = this.combineState('y');
  readonly zCombine = this.combineState('z');
  axisCombine(key: AxisKey): AxisCombineState {
    return key === 'x' ? this.xCombine : key === 'y' ? this.yCombine : this.zCombine;
  }

  /**
   * The indicator each axis shows, as every part of the panel reads it: A as published, or for a computed axis an
   * indicator made of A and B (`combinedIndicator`: the formula as its name, the unit of the result, the most
   * restrictive sensitivity of the two, no direction).
   */
  readonly xOption = computed(() => this.shownOption(this.xBase(), this.xCombine));
  readonly yOption = computed(() => this.shownOption(this.yBase(), this.yCombine));
  readonly zOption = computed(() => this.shownOption(this.zBase(), this.zCombine));

  /** The indicator shown on one axis (published or computed). */
  axisOption(key: AxisKey): IndicatorOption | undefined {
    return key === 'x' ? this.xOption() : key === 'y' ? this.yOption() : this.zOption();
  }

  private shownOption(
    base: IndicatorOption | undefined,
    combine: AxisCombineState,
  ): IndicatorOption | undefined {
    const c = combine.active();
    if (!base || !c) {
      return base;
    }
    const parts = {
      op: c.op,
      a: c.a.indicator,
      b: c.b.indicator,
      aPeriod: c.aPeriod,
      bPeriod: c.bPeriod,
    };
    const indicator = combinedIndicator(parts, [], combinedFormulaText(parts, formatPeriod));
    return {
      ...base,
      key: `${base.key}~${c.op}~${c.b.key}`,
      dataset: {
        ...base.dataset,
        geoLevels: base.dataset.geoLevels.filter((l) => c.b.dataset.geoLevels.includes(l)),
        sourceIds: [...new Set([...base.dataset.sourceIds, ...c.b.dataset.sourceIds])],
      },
      indicator,
    };
  }

  /** An axis is computed from two indicators. */
  readonly anyCombined = computed(
    () =>
      !!this.xCombine.active() ||
      !!this.yCombine.active() ||
      (this.is3d() && !!this.zCombine.active()),
  );

  private combineState(key: AxisKey): AxisCombineState {
    const param = (name: 'op' | 'with' | 'withperiod') => () =>
      this.params[`${key}${name}` as const]();
    const period = () =>
      key === 'x' ? this.xPeriod() : key === 'y' ? this.yPeriod() : this.zPeriod();
    const from = () => (key === 'x' ? this.xFrom() : key === 'y' ? this.yFrom() : this.zFrom());
    return new AxisCombineState({
      catalog: this.catalog,
      outline: (id) => this.observations.outline(id),
      op: param('op'),
      with: param('with'),
      withPeriod: param('withperiod'),
      a: computed(() => this.axisBase(key)),
      aPeriod: computed(period),
      aFrom: computed(from),
      keys: computed(() => this.withKeys(key)),
      fallback: (op) => this.withFallback(key, op),
      periods: (outline, option) => this.periodList(outline, option),
      on: computed(() => key !== 'z' || this.is3d()),
      // B of an earlier axis wins: a pair of Bs the rule forbids (ADR-0048) drops this axis's B.
      clash: computed(() => {
        const b = this.axisCombine(key).withOption()?.indicator;
        const earlier = (['x', 'y', 'z'] as const).slice(0, ['x', 'y', 'z'].indexOf(key));
        return earlier.some((k) => isForbiddenPair(b, this.axisCombine(k).withOption()?.indicator));
      }),
    });
  }

  /** Each axis's picker of B: the indicators {@link withKeys} allows, grouped like the axis pickers. */
  readonly withGroups = computed(() => {
    const groups = this.groups();
    const of = (key: AxisKey) => {
      const keys = new Set(this.withKeys(key));
      return filterGroups(groups, (k) => keys.has(k));
    };
    return { x: of('x'), y: of('y'), z: this.is3d() ? of('z') : [] };
  });

  /**
   * The indicators B of an axis may be: published at a level all the axes' own indicators share, and never a pair the
   * rule forbids (ADR-0048) with any axis's own indicator. (B of another axis is checked when both are in force.)
   */
  private withKeys(key: AxisKey): string[] {
    const levels = this.baseSharedLevels();
    const own = (['x', 'y', 'z'] as const).map((k) => this.axisBase(k)?.indicator);
    return this.keys().filter((k) => {
      const o = this.catalog.indicatorOption(parseIndicatorKey(k));
      return (
        !!o &&
        o.key !== this.axisBase(key)?.key &&
        o.dataset.geoLevels.some((l) => levels.includes(l)) &&
        mayCombine([...own, o.indicator])
      );
    });
  }

  /**
   * B when the link names none: for a share the total A is part of, else the population published at the level (for a
   * ratio or share); for a difference the first indicator of A's unit (A's own dataset first).
   */
  private withFallback(key: AxisKey, op: AxisOp): string | null {
    const a = this.axisBase(key);
    const keys = this.withKeys(key);
    if (!a) {
      return null;
    }
    const offered = (ref: IndicatorRef | null | undefined) => {
      const k = ref ? `${ref.datasetId}/${ref.indicatorId}` : null;
      return k && keys.includes(k) ? k : null;
    };
    if (op === 'minus') {
      const same = keys.filter(
        (k) =>
          this.catalog.indicatorOption(parseIndicatorKey(k))?.indicator.unit === a.indicator.unit,
      );
      return same.find((k) => k.startsWith(`${a.dataset.id}/`)) ?? same[0] ?? null;
    }
    const total =
      op === 'share' && a.indicator.partOf
        ? offered({ datasetId: a.dataset.id, indicatorId: a.indicator.partOf })
        : null;
    const levels = this.baseSharedLevels();
    const requested = this.params.level();
    const level = levels.find((l) => l === requested) ?? levels[0] ?? null;
    const population = offered(
      populationIndicator(this.catalog.datasets(), this.geography.countryCode, level, null),
    );
    return total ?? population ?? keys[0] ?? null;
  }

  // ---- Level of places ----

  /** Comparable levels the axes' own indicators (two, or three in 3D) are all published at, coarse first. */
  private readonly baseSharedLevels = computed(() => {
    const x = this.xBase()?.dataset.geoLevels ?? [];
    const y = this.yBase()?.dataset.geoLevels ?? [];
    const z = this.zBase()?.dataset.geoLevels;
    return this.comparableLevels().filter(
      (l) => x.includes(l) && y.includes(l) && (!z || z.includes(l)),
    );
  });
  private readonly idsByLevel = computed(() => idsByLevel(this.geography.entities()));
  /**
   * Those levels where every second indicator of a computed axis (ADR-0092) is published too, and where each indicator
   * itself has values: its dataset may have more levels. An indicator whose periods are not read yet, or could not be,
   * counts at every level of its dataset.
   */
  private readonly sharedLevels = computed<readonly GeoLevel[]>(
    () => {
      const withs = (['x', 'y', 'z'] as const).map((k) => this.axisCombine(k));
      const shown: readonly (readonly [IndicatorOption | undefined, DatasetOutline | undefined])[] =
        [
          [this.xBase(), valueOf(this.xOutline)],
          [this.yBase(), valueOf(this.yOutline)],
          [this.zBase(), valueOf(this.zOutline)],
          ...withs.map((c) => [c.withOption(), valueOf(c.outline)] as const),
        ];
      return shown.reduce<readonly GeoLevel[]>((levels, [option, outline]) => {
        const published = option
          ? levels.filter((l) => option.dataset.geoLevels.includes(l))
          : levels;
        return option && outline?.datasetId === option.dataset.id
          ? levelsWithValues(outline, option.indicator.id, published, this.idsByLevel())
          : published;
      }, this.baseSharedLevels());
    },
    // The same levels are the same choice: a level just picked is not put back when another outline arrives.
    { equal: (a, b) => a.join() === b.join() },
  );
  /**
   * The requested level if both indicators have it, else the maps' coarse level (counties) if they share it, else the
   * coarsest they share: development regions only for indicators published there and not by county (ADR-0035).
   */
  readonly levelChoice = computed(() => {
    const shared = this.sharedLevels();
    const coarse = mapLevels(this.catalog.boundaryLevels()).coarse;
    const fallback = coarse && shared.includes(coarse) ? coarse : (shared[0] ?? null);
    return resolveChoice(this.params.level(), shared, fallback);
  });
  readonly chosenLevel = linkedSignal<GeoLevel | null>(() => this.levelChoice().value);
  /** The level switch: every comparable level, those the indicators do not share disabled. */
  readonly levelOptions = computed(() =>
    this.comparableLevels().map((id) => ({
      id,
      label: this.levelName(id),
      disabled: !this.sharedLevels().includes(id),
    })),
  );
  /** Why levels are greyed out, in words next to them (a disabled option shows no tooltip and takes no focus). */
  readonly levelHint = computed(() => {
    const off = this.levelOptions().filter((l) => l.disabled);
    return off.length > 0 ? this.notSharedText(orList(off.map((l) => lowerFirst(l.label)))) : null;
  });
  /** The catalog's level name inside a sentence ("county"), for sentences about the places correlated. */
  readonly levelNoun = computed(() => lowerFirst(this.levelName(this.chosenLevel())));

  readonly places = computed(() => {
    const level = this.chosenLevel();
    return level ? this.geography.atLevel(level) : [];
  });
  readonly placeIds = computed(() => new Set(this.places().map((c) => c.id)));

  levelName(level: GeoLevel | null): string {
    return this.catalog.levelName(level);
  }

  /**
   * "The two indicators are not both published by municipality." (three in 3D), with "; showing region instead" when
   * another level is shown.
   */
  notSharedText(levels: string, shown: string | null = null): string {
    if (shown) {
      return this.is3d()
        ? $localize`:Notice; the three correlated indicators lack a common level of the link, another level is shown@@data.correlationPanel.notShared3dShowing:The three indicators are not all published by ${levels}:levels:; showing ${shown}:shown: instead.`
        : $localize`:Notice; the two correlated indicators lack a common level of the link, another level is shown@@data.correlationPanel.notSharedShowing:The two indicators are not both published by ${levels}:levels:; showing ${shown}:shown: instead.`;
    }
    return this.is3d()
      ? $localize`:Hint next to the greyed-out levels of places on the 3D tab@@data.correlationPanel.notShared3d:The three indicators are not all published by ${levels}:levels:.`
      : $localize`:Hint next to the greyed-out levels of places@@data.correlationPanel.notShared:The two indicators are not both published by ${levels}:levels:.`;
  }

  // ---- Periods ----

  /** Which periods each axis has at the level; for a dataset published per year, without loading its rows. */
  readonly xOutline = rxResource({
    params: () => this.xBase()?.dataset.id,
    stream: ({ params }) => this.observations.outline(params),
  });
  readonly yOutline = rxResource({
    params: () => this.yBase()?.dataset.id,
    stream: ({ params }) => this.observations.outline(params),
  });
  readonly zOutline = rxResource({
    params: () => this.zBase()?.dataset.id,
    stream: ({ params }) => this.observations.outline(params),
  });

  /** An axis's periods at the level, latest first. */
  periodList(outline: DatasetOutline | undefined, option: IndicatorOption | undefined): string[] {
    const level = this.chosenLevel();
    return outline && option && level && outline.datasetId === option.dataset.id
      ? outline.periods(option.indicator.id, level, this.placeIds()).slice().reverse()
      : [];
  }
  readonly xPeriodList = computed(() => this.periodList(valueOf(this.xOutline), this.xBase()));
  readonly yPeriodList = computed(() => this.periodList(valueOf(this.yOutline), this.yBase()));
  readonly zPeriodList = computed(() => this.periodList(valueOf(this.zOutline), this.zBase()));

  /**
   * The requested period if the indicator has values at the level for it, else its default: the closest year to the
   * other axes' (ADR-0101), or for a modelled indicator the period of the current year (`defaultPeriod`, ADR-0041), as
   * Explore opens it. The URL echoes the chosen period, so it is kept when the indicator changes if the new one has it.
   */
  readonly xPeriodChoice = computed(() =>
    axisPeriod(this.xAxis(), this.lagAsked() ? [] : [this.yAxis()]),
  );
  readonly yPeriodChoice = computed(() => axisPeriod(this.yAxis(), [this.xAxis()]));
  readonly zPeriodChoice = computed<Choice<string>>(() =>
    this.is3d()
      ? axisPeriod(this.zAxis(), [this.xAxis(), this.yAxis()])
      : { value: null, rejected: null },
  );
  /** With a lag Y's period follows X's, so X keeps its own latest. */
  private readonly lagAsked = computed(() => !this.is3d() && !!this.params.lag());
  private readonly xAxis = computed(() =>
    axisPeriods(this.params.xperiod(), this.xPeriodList(), this.xBase(), this.xOutline),
  );
  private readonly yAxis = computed(() =>
    axisPeriods(this.params.yperiod(), this.yPeriodList(), this.yBase(), this.yOutline),
  );
  private readonly zAxis = computed(() =>
    axisPeriods(this.params.zperiod(), this.zPeriodList(), this.zBase(), this.zOutline),
  );
  readonly xPeriod = linkedSignal<string | undefined>(
    () => this.xPeriodChoice().value ?? undefined,
  );
  /** Y's period: its own, or X's plus the lag when one is set (2D). */
  readonly yPeriod = linkedSignal<string | undefined>(() => {
    const k = this.lagShift();
    const xp = this.xPeriod();
    return k !== null && isYear(xp) ? shiftYear(xp, k) : (this.yPeriodChoice().value ?? undefined);
  });
  readonly zPeriod = linkedSignal<string | undefined>(
    () => this.zPeriodChoice().value ?? undefined,
  );

  // ---- % change between two periods (ADR-0030) ----

  readonly xFromChoice = computed(() =>
    fromChoice(this.params.xfrom(), this.xPeriodList(), this.xPeriod(), !!this.xOutline.error()),
  );
  readonly yFromChoice = computed(() =>
    fromChoice(this.params.yfrom(), this.yPeriodList(), this.yPeriod(), !!this.yOutline.error()),
  );
  readonly zFromChoice = computed<Choice<string>>(() =>
    this.is3d()
      ? fromChoice(this.params.zfrom(), this.zPeriodList(), this.zPeriod(), !!this.zOutline.error())
      : { value: null, rejected: null },
  );
  /** The earlier period of the % change shown on the axis; undefined: the axis shows the value of its period. */
  readonly xFrom = linkedSignal<string | undefined>(() => this.xFromChoice().value ?? undefined);
  readonly yFrom = linkedSignal<string | undefined>(() => this.yFromChoice().value ?? undefined);
  readonly zFrom = linkedSignal<string | undefined>(() => this.zFromChoice().value ?? undefined);
  readonly xChange = computed(() => changeOf(this.xFrom(), this.xPeriod()));
  readonly yChange = computed(() => changeOf(this.yFrom(), this.yPeriod()));
  readonly zChange = computed(() => (this.is3d() ? changeOf(this.zFrom(), this.zPeriod()) : null));

  // ---- Lag (2D) ----

  /** The lags (years) for which Y has a period, from X's period. */
  readonly lagList = computed(() => feasibleLags(this.xPeriod(), this.yPeriodList()));
  /** Why no lag can be set, in words; null when one can. */
  readonly lagReason = computed<string | null>(() => {
    const xo = this.xBase();
    const yo = this.yBase();
    if (!xo || !yo) {
      return null;
    }
    if (xo.dataset.temporalResolution !== 'annual' || yo.dataset.temporalResolution !== 'annual') {
      return $localize`:Why the lag control is off; the indicators are not both yearly@@data.correlationPanel.lagNotAnnual:A lag needs both indicators published per year.`;
    }
    // Y's start is read from the link (its own choice depends on Y's period, which the lag sets); the axis controls
    // clear the lag when the user switches an axis to a % change.
    if (this.xFrom() || this.params.yfrom()) {
      return $localize`:Why the lag control is off while an axis shows a computed % change@@data.correlationPanel.lagChange:A lag is not available while an axis shows a % change.`;
    }
    // Y's computed axis is read from the link for the same reason; the controls clear the lag when one is set.
    if (this.xCombine.op() || this.params.yop()) {
      return $localize`:Why the lag control is off while an axis is computed from two indicators (ADR-0092)@@axisMaths.lagCombined:A lag is not available while an axis is computed from two indicators.`;
    }
    if (this.lagList().length === 0) {
      const max = formatNumber(MAX_LAG);
      return $localize`:Why the lag control is off; Y has no period near X's; max is a number of years@@data.correlationPanel.lagNone:Y has no period within ${max}:max: years of X's.`;
    }
    return null;
  });
  readonly lagChoice = computed(() => {
    const raw = this.params.lag();
    if (this.is3d() || !raw) {
      return { value: null, rejected: null };
    }
    return this.lagReason() !== null
      ? { value: null, rejected: raw }
      : resolveLag(parseLag(raw), raw, this.lagList());
  });
  /** The chosen lag in years (the select); null: Y has its own period. */
  readonly lagK = linkedSignal<number | null>(() => this.lagChoice().value);
  /** The lag in force: set, allowed and feasible for X's period. */
  readonly lagShift = computed<number | null>(() => {
    const k = this.lagK();
    return !this.is3d() && k !== null && this.lagReason() === null && this.lagList().includes(k)
      ? k
      : null;
  });
  readonly lagOn = computed(() => this.lagShift() !== null);
  readonly lagOptions = computed(() => this.lagList().map((k) => ({ k, label: lagLabel(k) })));
}

/** The requested start of a % change if it is a period before the end; else the earliest such period. */
function fromChoice(
  requested: string | undefined,
  periods: readonly string[],
  end: string | undefined,
  failed: boolean,
): Choice<string> {
  if (!requested) {
    return { value: null, rejected: null };
  }
  if (failed) {
    return { value: requested, rejected: null };
  }
  const earlier = periods.filter((p) => !!end && p < end);
  return resolveChoice(requested, earlier, earlier.at(-1) ?? null);
}
