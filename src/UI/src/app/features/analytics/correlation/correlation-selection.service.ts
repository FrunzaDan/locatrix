import { computed, inject, Injectable, linkedSignal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { CatalogStore, IndicatorOption } from '../../../core/stores/catalog-store.service';
import { GeographyStore } from '../../../core/stores/geography-store.service';
import { ObservationStore } from '../../../shared/analytics/observation-store.service';
import { mapLevels } from '../../../shared/map/map-levels';
import { IndicatorDefinition, parseIndicatorKey } from '../../../interfaces/catalog';
import { GeoLevel } from '../../../interfaces/geography';
import { lowerFirst } from '../../../core/i18n/text';
import { formatNumber } from '../../../core/i18n/format';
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
import { defaultPeriod } from '../../../core/data/indicator-kind';
import { lagLabel, orList } from './correlation-texts';
import { AxisKey, changeOf, CorrelationParams, MIN_PLACES } from './correlation-model';

/**
 * What the correlation panel shows, resolved from its query parameters against the catalog: the indicator of each
 * axis, the level of places, each axis's period and the start of its % change (ADR-0030), and the lag (2D). Each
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
  /** The catalog's featured indicators (KPIs, then rankings) in their order; none in an older catalog. */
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

  readonly xOption = computed(() =>
    this.catalog.indicatorOption(parseIndicatorKey(this.xKey() ?? '')),
  );
  readonly yOption = computed(() =>
    this.catalog.indicatorOption(parseIndicatorKey(this.yKey() ?? '')),
  );
  readonly zOption = computed(() =>
    this.is3d() ? this.catalog.indicatorOption(parseIndicatorKey(this.zKey() ?? '')) : undefined,
  );

  /** The indicator on one axis (its sources and dataset link are shown under its picker). */
  axisOption(key: AxisKey): IndicatorOption | undefined {
    return key === 'x' ? this.xOption() : key === 'y' ? this.yOption() : this.zOption();
  }

  // ---- Level of places ----

  /** Comparable levels all the indicators (two, or three in 3D) are published at, coarse first. */
  private readonly sharedLevels = computed(() => {
    const x = this.xOption()?.dataset.geoLevels ?? [];
    const y = this.yOption()?.dataset.geoLevels ?? [];
    const z = this.zOption()?.dataset.geoLevels;
    return this.comparableLevels().filter(
      (l) => x.includes(l) && y.includes(l) && (!z || z.includes(l)),
    );
  });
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
    params: () => this.xOption()?.dataset.id,
    stream: ({ params }) => this.observations.outline(params),
  });
  readonly yOutline = rxResource({
    params: () => this.yOption()?.dataset.id,
    stream: ({ params }) => this.observations.outline(params),
  });
  readonly zOutline = rxResource({
    params: () => this.zOption()?.dataset.id,
    stream: ({ params }) => this.observations.outline(params),
  });

  /** An axis's periods at the level, latest first. */
  periodList(outline: DatasetOutline | undefined, option: IndicatorOption | undefined): string[] {
    const level = this.chosenLevel();
    return outline && option && level && outline.datasetId === option.dataset.id
      ? outline.periods(option.indicator.id, level, this.placeIds()).slice().reverse()
      : [];
  }
  readonly xPeriodList = computed(() => this.periodList(valueOf(this.xOutline), this.xOption()));
  readonly yPeriodList = computed(() => this.periodList(valueOf(this.yOutline), this.yOption()));
  readonly zPeriodList = computed(() => this.periodList(valueOf(this.zOutline), this.zOption()));

  /**
   * The requested period if the indicator has values at the level for it, else its default: the latest, or for a
   * modelled indicator the period of the current year (`defaultPeriod`, ADR-0041), as Explore opens it. The URL echoes
   * the chosen period, so it is kept when the indicator changes if the new one has it.
   */
  readonly xPeriodChoice = computed(() =>
    periodChoice(
      this.params.xperiod(),
      this.xPeriodList(),
      this.xOption(),
      !!this.xOutline.error(),
    ),
  );
  readonly yPeriodChoice = computed(() =>
    periodChoice(
      this.params.yperiod(),
      this.yPeriodList(),
      this.yOption(),
      !!this.yOutline.error(),
    ),
  );
  readonly zPeriodChoice = computed<Choice<string>>(() =>
    this.is3d()
      ? periodChoice(
          this.params.zperiod(),
          this.zPeriodList(),
          this.zOption(),
          !!this.zOutline.error(),
        )
      : { value: null, rejected: null },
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
    const xo = this.xOption();
    const yo = this.yOption();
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

function periodChoice(
  requested: string | undefined,
  periods: readonly string[],
  option: IndicatorOption | undefined,
  failed: boolean,
): Choice<string> {
  // Without observations nothing can be checked: keep the request so the link survives a failed load.
  return failed
    ? { value: requested ?? null, rejected: null }
    : resolveChoice(
        requested,
        periods,
        defaultPeriod(periods, option?.indicator, periods[0]) ?? null,
      );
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
