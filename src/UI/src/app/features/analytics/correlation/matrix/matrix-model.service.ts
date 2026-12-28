import { computed, inject, Injectable, linkedSignal, Signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { forkJoin, map, of } from 'rxjs';
import { LocatrixDataSource } from '../../../../core/data/data-source.service';
import { yearOf } from '../../../../core/data/observation-parts';
import { CatalogStore, IndicatorOption } from '../../../../core/stores/catalog-store.service';
import { GeographyStore } from '../../../../core/stores/geography-store.service';
import { valueOf } from '../../../../core/stores/resource-value';
import { GeoLevel } from '../../../../interfaces/geography';
import { LinkLevel } from '../../../../interfaces/links';
import {
  DatasetOutline,
  sameYearsRequest,
  YearsRequest,
  yearsRequest,
} from '../../../../shared/analytics/dataset-outline';
import { ObservationIndex } from '../../../../shared/analytics/observation-index';
import { mergeGaps, splitCoverageGaps } from '../../../../shared/analytics/coverage-gaps';
import { ObservationStore } from '../../../../shared/analytics/observation-store.service';
import {
  MatrixCell,
  MatrixColumn,
  MAX_MATRIX,
  pairKey,
  rankMatrix,
} from '../../../../shared/analytics/rank-matrix';
import { featuredFirst } from '../../../../shared/indicators/indicator-groups';
import {
  isAxisCandidate,
  isForbiddenPair,
  offeredInPickers,
} from '../../../../shared/indicators/indicator-traits';
import { mapLevels } from '../../../../shared/map/map-levels';
import { choiceNotice, resolveChoice } from '../../analytics-url-state';
import { MatrixUrlState, splitList } from './matrix-url-state';

/** What the page binds: the matrix keys of the link. */
export interface MatrixLink {
  readonly mcat: Signal<string | undefined>;
  readonly mind: Signal<string | undefined>;
  readonly mlevel: Signal<string | undefined>;
  readonly mperiod: Signal<string | undefined>;
}

/** Fewest places a level needs to be correlated (as the other tabs). */
const MIN_PLACES = 3;

/** One indicator of the matrix with the period it is shown for. */
export interface MatrixIndicator {
  readonly option: IndicatorOption;
  /** The period used; undefined when the indicator has none at or before the chosen year. */
  readonly period: string | undefined;
  /** Places with a value. */
  readonly places: number;
}

/**
 * What the correlation matrix asks for and finds: categories, the indicators among them (at most 12), a level and a
 * year, each judged against the link (`notices` says what could not be used) and kept as the reader changes it; the
 * observations of exactly the indicators chosen, loaded per year where the dataset is published that way; the cells;
 * the pairs `links.json` holds. The panel connects its inputs once.
 */
@Injectable()
export class MatrixModel {
  private readonly catalog = inject(CatalogStore);
  private readonly geography = inject(GeographyStore);
  private readonly observations = inject(ObservationStore);
  private readonly dataSource = inject(LocatrixDataSource);
  private inputs: MatrixLink | null = null;

  connect(inputs: MatrixLink): void {
    this.inputs = inputs;
  }

  private get link(): MatrixLink {
    if (!this.inputs) {
      throw new Error('MatrixModel is read before the panel connected its inputs');
    }
    return this.inputs;
  }

  // ---- Choices ----

  readonly categoryOptions = computed(() =>
    this.catalog
      .categoryOptions()
      .map((o) => ({ id: o.id, depth: o.depth, name: this.catalog.categoryName(o.id) })),
  );
  private readonly categoryIds = computed(() => this.categoryOptions().map((o) => o.id));
  /** The link's categories; null when it names none, empty when the reader unticked them all (`mcat=`). */
  private readonly requestedCategories = computed(() => splitList(this.link.mcat()));
  readonly categoryChoice = computed(() => {
    const ids = this.categoryIds();
    const asked = this.requestedCategories() ?? [];
    if (this.requestedCategories()?.length === 0) {
      return { value: [], rejected: [] };
    }
    const known = asked.filter((id) => ids.includes(id));
    if (known.length > 0) {
      return { value: known, rejected: asked.filter((id) => !ids.includes(id)) };
    }
    // The default: the category of the first headline indicator, else the first category.
    const featured = this.catalog.featured();
    const first = [...(featured?.kpis ?? []), ...(featured?.rankings ?? [])][0];
    const own = first ? this.catalog.dataset(first.datasetId)?.category : undefined;
    const fallback = (own && ids.includes(own) ? own : ids[0]) ?? null;
    return { value: fallback ? [fallback] : [], rejected: asked };
  });
  readonly categories = linkedSignal<string[]>(() => [...this.categoryChoice().value]);

  /** Every level with at least three places, coarse first. */
  readonly comparableLevels = computed<readonly GeoLevel[]>(() => {
    const counts = new Map<GeoLevel, number>();
    for (const e of this.geography.entities()) {
      counts.set(e.level, (counts.get(e.level) ?? 0) + 1);
    }
    return (this.catalog.country()?.levels ?? [])
      .map((l) => l.id)
      .filter((l) => (counts.get(l) ?? 0) >= MIN_PLACES);
  });
  readonly levelChoice = computed(() => {
    const levels = this.comparableLevels();
    const coarse = mapLevels(this.catalog.boundaryLevels()).coarse;
    return resolveChoice(
      this.link.mlevel(),
      levels,
      coarse && levels.includes(coarse) ? coarse : (levels[0] ?? null),
    );
  });
  readonly level = linkedSignal<GeoLevel | null>(() => this.levelChoice().value);
  readonly levelOptions = computed(() =>
    this.comparableLevels().map((id) => ({ id, label: this.catalog.levelName(id) })),
  );
  readonly places = computed(() => {
    const level = this.level();
    return level ? this.geography.atLevel(level) : [];
  });
  private readonly placeIds = computed(() => new Set(this.places().map((p) => p.id)));

  /** Indicators of the chosen categories that the 2D pickers offer and the level publishes, in catalog order. */
  readonly candidates = computed<IndicatorOption[]>(() => {
    const level = this.level();
    const scope = new Set(this.categories().flatMap((c) => this.catalog.categoryScope(c)));
    return level
      ? this.catalog
          .indicatorOptions()
          .filter(
            (o) =>
              o.dataset.countryCode === this.geography.countryCode &&
              scope.has(o.dataset.category) &&
              o.dataset.geoLevels.includes(level) &&
              isAxisCandidate(o.indicator) &&
              offeredInPickers(o),
          )
      : [];
  });
  private readonly candidateKeys = computed(() => this.candidates().map((o) => o.key));
  readonly indicatorChoice = computed(() => {
    const keys = this.candidateKeys();
    const asked = splitList(this.link.mind()) ?? [];
    const known = asked.filter((k) => keys.includes(k));
    const featured = this.catalog.featured();
    const ordered = featuredFirst(
      keys,
      [...(featured?.kpis ?? []), ...(featured?.rankings ?? [])],
      (k) => this.candidates().find((o) => o.key === k),
    );
    return {
      value: (known.length > 0 ? known : ordered).slice(0, MAX_MATRIX),
      rejected: asked.filter((k) => !keys.includes(k)),
      overflow: Math.max(0, known.length - MAX_MATRIX),
    };
  });
  /** The indicators chosen, none when all were unticked (`mind=`); null: the default ones (the first of the categories). */
  readonly picked = linkedSignal<string[] | null>(() => {
    const asked = splitList(this.link.mind());
    return asked && asked.length > 0 ? this.indicatorChoice().value : asked;
  });
  readonly chosenKeys = computed<string[]>(() => this.picked() ?? this.indicatorChoice().value);
  readonly chosen = computed(() => {
    const byKey = new Map(this.candidates().map((o) => [o.key, o] as const));
    return this.chosenKeys()
      .map((k) => byKey.get(k))
      .filter((o): o is IndicatorOption => !!o);
  });

  // ---- Periods ----

  private readonly datasetIds = computed(() =>
    [...new Set(this.chosen().map((o) => o.dataset.id))].sort(),
  );
  readonly outlines = rxResource({
    params: () => this.datasetIds(),
    stream: ({ params }) =>
      params.length === 0
        ? of(new Map<string, DatasetOutline>())
        : forkJoin(params.map((id) => this.observations.outline(id))).pipe(
            map((list) => new Map(list.map((o) => [o.datasetId, o] as const))),
          ),
  });
  /** Each chosen indicator's periods at the level, latest first. */
  private readonly periodsByKey = computed(() => {
    const outlines = valueOf(this.outlines);
    const level = this.level();
    const result = new Map<string, string[]>();
    if (!outlines || !level) {
      return result;
    }
    for (const o of this.chosen()) {
      result.set(
        o.key,
        outlines
          .get(o.dataset.id)
          ?.periods(o.indicator.id, level, this.placeIds())
          .slice()
          .reverse() ?? [],
      );
    }
    return result;
  });
  /** The years the chosen indicators have periods in, latest first. */
  readonly yearOptions = computed(() =>
    [...new Set([...this.periodsByKey().values()].flatMap((ps) => ps.map(yearOf)))]
      .sort()
      .reverse(),
  );
  readonly periodChoice = computed(() => {
    const asked = this.link.mperiod() || null;
    if (!asked || !valueOf(this.outlines)) {
      return { value: asked, rejected: null as string | null };
    }
    return this.yearOptions().includes(asked)
      ? { value: asked, rejected: null }
      : { value: null, rejected: asked };
  });
  readonly year = linkedSignal<string | null>(() => this.periodChoice().value);

  /** The chosen indicators with their periods: the latest in or before the year, else the latest. */
  readonly indicators = computed<MatrixIndicator[]>(() => {
    const year = this.year();
    return this.chosen().map((option) => {
      const periods = this.periodsByKey().get(option.key) ?? [];
      const period = year ? periods.find((p) => yearOf(p) <= year) : periods[0];
      return { option, period, places: 0 };
    });
  });

  // ---- Observations ----

  private readonly requests = computed<readonly YearsRequest[]>(
    () => {
      const outlines = valueOf(this.outlines);
      if (!outlines) {
        return [];
      }
      return this.datasetIds().flatMap((id) => {
        const periods = this.indicators()
          .filter((i) => i.option.dataset.id === id)
          .map((i) => i.period);
        const request = yearsRequest(outlines.get(id), id, periods);
        return request ? [request] : [];
      });
    },
    { equal: (a, b) => a.length === b.length && a.every((r, i) => sameYearsRequest(r, b[i])) },
  );
  readonly data = rxResource({
    params: () => this.requests(),
    stream: ({ params }) =>
      params.length === 0
        ? of(new Map<string, ObservationIndex>())
        : forkJoin(params.map((r) => this.observations.request(r))).pipe(
            map((list) => new Map(list.map((i) => [i.datasetId, i] as const))),
          ),
  });

  /** Whether the observations of every chosen indicator are loaded (a dataset published per year: its years). */
  readonly ready = computed(() => {
    const data = valueOf(this.data);
    return (
      !!data &&
      !!valueOf(this.outlines) &&
      this.requests().length > 0 &&
      this.datasetIds().every((id) => data.has(id))
    );
  });
  readonly failed = computed(() => !!this.outlines.error() || !!this.data.error());
  readonly loading = computed(() => this.outlines.isLoading() || this.data.isLoading());

  /** Each chosen indicator's values at its period, split as the 2D chart does: a coverage gap is no measurement (ADR-0027). */
  private readonly splits = computed(() => {
    const data = valueOf(this.data);
    if (!data || !this.ready()) {
      return [];
    }
    return this.indicators().map(({ option, period }) => {
      const index = data.get(option.dataset.id);
      const values =
        index && period && index.holds(period)
          ? index.valuesAt(option.indicator.id, period, this.placeIds())
          : new Map<string, number>();
      return splitCoverageGaps(values, index, option.dataset, option.indicator.id, period);
    });
  });
  /** The measured values of each chosen indicator: what ρ and n are computed from. */
  readonly columns = computed<MatrixColumn[]>(() => {
    const indicators = this.indicators();
    return this.splits().map((s, i) => ({ key: indicators[i].option.key, values: s.measured }));
  });
  /** The labels of the flags whose values were left out; none for most indicators. */
  readonly gapLabels = computed(() => mergeGaps(...this.splits()).labels);
  readonly shown = computed<MatrixIndicator[]>(() =>
    this.indicators().map((i, at) => ({ ...i, places: this.columns()[at]?.values.size ?? 0 })),
  );
  readonly cells = computed<MatrixCell[][]>(() => {
    const options = this.indicators().map((i) => i.option.indicator);
    return rankMatrix(this.columns(), (i, j) => isForbiddenPair(options[i], options[j]));
  });

  // ---- Pairs the build found ----

  private readonly linksFile = rxResource({ stream: () => this.dataSource.links() });
  /** The level of `links.json` for the country and level, when published. */
  readonly linkLevel = computed<LinkLevel | undefined>(() =>
    valueOf(this.linksFile)?.levels.find(
      (l) => l.countryCode === this.geography.countryCode && l.level === this.level(),
    ),
  );
  readonly found = computed(
    () =>
      new Set(
        (this.linkLevel()?.links ?? []).map((l) =>
          pairKey(`${l.x.datasetId}/${l.x.indicatorId}`, `${l.y.datasetId}/${l.y.indicatorId}`),
        ),
      ),
  );
  readonly linksReady = computed(() => this.linksFile.hasValue() || !!this.linksFile.error());
  readonly linksCredit = computed(() => valueOf(this.linksFile)?.credits?.attribution ?? '');

  // ---- URL ----

  readonly notices = computed<string[]>(() => {
    const out: string[] = [];
    const what = $localize`:Noun in a link notice; a catalog category@@matrix.model.categoryNoun:category`;
    for (const id of this.categoryChoice().rejected) {
      const shown = this.categoryChoice().value[0];
      out.push(choiceNotice(what, id, shown ? this.catalog.categoryName(shown) : null));
    }
    const level = this.levelChoice();
    if (level.rejected) {
      out.push(
        choiceNotice(
          $localize`:Noun in a link notice; a level of places@@matrix.model.levelNoun:level of places`,
          level.rejected,
          level.value ? this.catalog.levelName(level.value) : null,
        ),
      );
    }
    for (const key of this.indicatorChoice().rejected) {
      out.push(
        choiceNotice(
          $localize`:Noun in a link notice; an indicator of the matrix@@matrix.model.indicatorNoun:indicator of these categories`,
          key,
          null,
        ),
      );
    }
    const period = this.periodChoice();
    if (period.rejected) {
      out.push(
        choiceNotice(
          $localize`:Noun in a link notice; a year@@matrix.model.yearNoun:year`,
          period.rejected,
          null,
        ),
      );
    }
    return out;
  });

  /** What the page writes to the URL: the choices on screen (the indicators only once chosen). */
  readonly state = computed<MatrixUrlState>(() => ({
    active: true,
    categories: this.categories(),
    indicators: this.picked(),
    level: this.level(),
    period: this.year(),
  }));
}
