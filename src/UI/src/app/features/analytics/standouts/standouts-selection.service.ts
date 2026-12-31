import { computed, inject, Injectable, linkedSignal, Signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { forkJoin, map } from 'rxjs';
import { whenNotPublished } from '../../../core/data/catalog-files';
import { LocatrixDataSource } from '../../../core/data/data-source.service';
import { defaultPeriod } from '../../../core/data/indicator-kind';
import { formatPeriod } from '../../../core/i18n/format';
import { lowerFirst } from '../../../core/i18n/text';
import { CatalogStore } from '../../../core/stores/catalog-store.service';
import { ContentStore } from '../../../core/stores/content-store.service';
import { GeographyStore } from '../../../core/stores/geography-store.service';
import { valueOf } from '../../../core/stores/resource-value';
import { indicatorKey, parseIndicatorKey } from '../../../interfaces/catalog';
import { GeoLevel } from '../../../interfaces/geography';
import { LinkControl } from '../../../interfaces/links';
import { inStandouts } from '../../../shared/analytics/analytics-questions';
import { ObservationStore } from '../../../shared/analytics/observation-store.service';
import { isControlDataset, MIN_STANDOUT_PLACES } from '../../../shared/analytics/standouts';
import { isDenominator } from '../../../shared/indicators/indicator-concepts';
import { featuredFirst, groupIndicators } from '../../../shared/indicators/indicator-groups';
import { mapLevels } from '../../../shared/map/map-levels';
import { Choice, resolveChoice } from '../analytics-url-state';
import { exampleCards } from '../example-gallery/example-cards';
import { StandoutsUrlState } from '../standouts-url-state';
import { placeSelection } from './standouts-place-selection';
import {
  availableStandoutsTemplates,
  shownStandoutsExample,
  standoutsTemplateParams,
} from './standouts-templates';

/** The two sides of the fit, as `sodir` names them. */
export const SIDES = ['above', 'below'] as const;
export type Side = (typeof SIDES)[number];

/** The query parameters of the Stand-outs tab, as the router binds them to the panel's inputs. */
export interface StandoutsLink {
  readonly soind: Signal<string | undefined>;
  readonly solevel: Signal<string | undefined>;
  readonly soperiod: Signal<string | undefined>;
  readonly sodir: Signal<string | undefined>;
  readonly soplace: Signal<string | undefined>;
}

/**
 * What the Stand-outs tab asks for (ADR-0087): the levels with controls, the indicator, its level and period, the list
 * and the place, each judged against the link and kept as the reader changes it; and the country's examples (ADR-0145).
 * The panel computes the fit.
 */
@Injectable()
export class StandoutsSelection {
  private readonly catalog = inject(CatalogStore);
  private readonly content = inject(ContentStore);
  private readonly geography = inject(GeographyStore);
  private readonly observations = inject(ObservationStore);
  private readonly dataSource = inject(LocatrixDataSource);
  private inputs: StandoutsLink | null = null;

  connect(inputs: StandoutsLink): void {
    this.inputs = inputs;
    this.content.loadExamples();
  }

  private get link(): StandoutsLink {
    if (!this.inputs) {
      throw new Error('StandoutsSelection is read before the panel connected its inputs');
    }
    return this.inputs;
  }

  // ---- The controls of each level (its stand-outs file) ----

  /** Catalog levels with enough places for a fit, coarse first. */
  private readonly placeLevels = computed<GeoLevel[]>(() => {
    const counts = new Map<GeoLevel, number>();
    for (const e of this.geography.entities()) {
      counts.set(e.level, (counts.get(e.level) ?? 0) + 1);
    }
    return (this.catalog.country()?.levels ?? [])
      .map((l) => l.id)
      .filter((l) => (counts.get(l) ?? 0) >= MIN_STANDOUT_PLACES);
  });
  /**
   * The published stand-outs of those levels: their controls are the ones the build fitted on, so the tab and the place
   * pages hold the same things equal. A level the build published none for is left out.
   */
  private readonly files = rxResource({
    params: () => {
      const levels = this.placeLevels();
      return levels.length > 0 ? levels : undefined;
    },
    stream: ({ params }) =>
      forkJoin(
        params.map((level) =>
          this.dataSource.standouts(this.geography.countryCode, level).pipe(whenNotPublished(null)),
        ),
      ).pipe(map((files) => files.filter((f) => f !== null))),
  });
  readonly filesSettled = computed(
    () => !!valueOf(this.files) || !!this.files.error() || this.placeLevels().length === 0,
  );
  readonly filesLoading = computed(() => this.files.isLoading());
  readonly filesFailed = computed(() => !!this.files.error());
  /** The build published no stand-outs at all, so there are no controls. */
  readonly noFiles = computed(() => valueOf(this.files)?.length === 0);
  controlsOf(level: GeoLevel | null): readonly LinkControl[] {
    return valueOf(this.files)?.find((f) => f.level === level)?.controls ?? [];
  }
  /** Levels with controls: only these are offered. */
  private readonly fitLevels = computed(() =>
    this.placeLevels().filter((l) => this.controlsOf(l).length > 0),
  );
  /** Why the other levels are not offered, in words. */
  readonly levelReasons = computed(() =>
    valueOf(this.files)
      ? this.placeLevels()
          .filter((l) => this.controlsOf(l).length === 0)
          .map((l) => {
            const level = lowerFirst(this.catalog.levelPlural(l));
            return $localize`:Why a level of places is not offered in the Stand-outs tab; LEVEL e.g. municipalities@@standouts.panel.noControls:Not offered for ${level}:level:: no figures for their size and wealth are published.`;
          })
      : [],
  );
  /** The levels a dataset may be fitted at: those with controls, none of them from the dataset itself. */
  private fittableLevels(dataset: {
    readonly id: string;
    readonly geoLevels: readonly GeoLevel[];
  }) {
    return this.fitLevels().filter(
      (l) => dataset.geoLevels.includes(l) && !isControlDataset(dataset.id, this.controlsOf(l)),
    );
  }

  // ---- Examples (ADR-0145) ----

  /** The country's examples the tab can open; none until they and the controls are read. */
  private readonly examples = computed(() =>
    availableStandoutsTemplates(
      this.content.standoutsTemplates() ?? [],
      this.catalog.indicatorOptions().filter(inStandouts),
      (dataset) => this.fittableLevels(dataset),
    ),
  );
  /**
   * The example a link without any of the tab's keys opens on: the first one. Undefined while the examples or the
   * controls load; null for a link that asks for something, and where there is none.
   */
  private readonly opening = computed(() => {
    const { soind, solevel, soperiod, sodir, soplace } = this.link;
    if (soind() || solevel() || soperiod() || sodir() || soplace()) {
      return null;
    }
    return this.content.standoutsTemplates() && this.filesSettled()
      ? (this.examples()[0] ?? null)
      : undefined;
  });
  /** Whether the example a bare link opens on is still being read. */
  readonly choosing = computed(() => this.opening() === undefined);
  readonly cards = computed(() =>
    exampleCards(
      this.examples(),
      standoutsTemplateParams,
      (t) => this.catalog.indicatorOption(t.indicator)?.indicator,
      (l) => this.catalog.levelPlural(l),
    ),
  );

  // ---- Indicator, level, period, side ----

  /** Non-sensitive, numeric, observed indicators that are not a control (ADR-0087). */
  readonly indicatorGroups = computed(() =>
    groupIndicators(
      this.catalog
        .indicatorOptions()
        .filter((o) => inStandouts(o) && this.fittableLevels(o.dataset).length > 0),
      this.fitLevels(),
    ),
  );
  private readonly keys = computed(() =>
    this.indicatorGroups().flatMap((g) => g.items.map((i) => i.value)),
  );
  readonly indicatorChoice = computed<Choice<string>>(() => {
    if (this.choosing()) {
      return { value: null, rejected: null };
    }
    const opening = this.opening();
    const example = opening ? indicatorKey(opening.indicator) : null;
    const featured = this.catalog.featured();
    const option = (k: string) => this.catalog.indicatorOption(parseIndicatorKey(k));
    const ordered = featuredFirst(
      this.keys(),
      [...(featured?.kpis ?? []), ...(featured?.rankings ?? [])],
      option,
    );
    const fallback =
      (example && this.keys().includes(example) ? example : null) ??
      ordered.find((k) => {
        const o = option(k);
        return !!o && !isDenominator(o.indicator);
      }) ??
      ordered[0] ??
      null;
    return resolveChoice(this.link.soind(), this.keys(), fallback);
  });
  readonly indicatorKey = linkedSignal<string | null>(() => this.indicatorChoice().value);
  readonly option = computed(() =>
    this.catalog.indicatorOption(parseIndicatorKey(this.indicatorKey() ?? '')),
  );

  /** The example of a bare link while its indicator is the one on screen: it gives the level and the list too. */
  private readonly exampleShown = computed(() => {
    const opening = this.opening();
    return opening && indicatorKey(opening.indicator) === this.indicatorKey() ? opening : null;
  });

  /** Levels the indicator is published at with controls from other datasets ("same dataset as a control"). */
  private readonly levels = computed(() => {
    const dataset = this.option()?.dataset;
    return dataset ? this.fittableLevels(dataset) : [];
  });
  readonly levelChoice = computed(() => {
    const levels = this.levels();
    const example = this.exampleShown()?.level;
    const coarse = example ?? mapLevels(this.catalog.boundaryLevels()).coarse;
    return resolveChoice(
      this.link.solevel(),
      levels,
      coarse && levels.includes(coarse) ? coarse : (levels[0] ?? null),
    );
  });
  readonly level = linkedSignal<GeoLevel | null>(() => this.levelChoice().value);
  readonly levelOptions = computed(() =>
    this.levels().map((id) => ({ id, label: this.catalog.levelPlural(id) })),
  );
  readonly levelNoun = computed(() => lowerFirst(this.catalog.levelName(this.level())));
  readonly levelHeading = computed(() => this.catalog.levelName(this.level()));
  readonly placeIds = computed(() => {
    const level = this.level();
    return new Set(level ? this.geography.atLevel(level).map((p) => p.id) : []);
  });

  readonly outline = rxResource({
    params: () => this.option()?.dataset.id,
    stream: ({ params }) => this.observations.outline(params),
  });
  private readonly periodsKnown = computed(
    () => valueOf(this.outline)?.datasetId === this.option()?.dataset.id || !!this.outline.error(),
  );
  /** The indicator's periods at the level, latest first. */
  private readonly periods = computed(() => {
    const outline = valueOf(this.outline);
    const option = this.option();
    const level = this.level();
    return outline && option && level && outline.datasetId === option.dataset.id
      ? [...outline.periods(option.indicator.id, level, this.placeIds())].reverse()
      : [];
  });
  readonly periodChoice = computed(() => {
    if (!this.periodsKnown() || this.outline.error()) {
      return { value: this.link.soperiod() ?? null, rejected: null };
    }
    const periods = this.periods();
    return resolveChoice(
      this.link.soperiod(),
      periods,
      defaultPeriod(periods, this.option()?.indicator, periods[0]) ?? null,
    );
  });
  readonly period = linkedSignal<string | null>(() => this.periodChoice().value);
  readonly periodOptions = computed(() =>
    this.periods().map((p) => ({ value: p, label: formatPeriod(p) })),
  );

  readonly sideChoice = computed(() =>
    resolveChoice<Side>(this.link.sodir(), SIDES, this.exampleShown()?.direction ?? null),
  );
  readonly side = linkedSignal<Side | null>(() => this.sideChoice().value);

  readonly place = placeSelection(
    computed(() => this.link.soplace()),
    this.placeIds,
  );

  readonly state = computed<StandoutsUrlState>(() => ({
    indicator: this.indicatorKey(),
    level: this.level(),
    period: this.period(),
    direction: this.side(),
    place: this.place.selected(),
  }));
  /** The example the view is or was changed from, also from a shared link. */
  readonly shown = computed(() => shownStandoutsExample(this.examples(), this.state()));
}
