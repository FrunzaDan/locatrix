import { FORM_FIELD_DEFAULTS } from '../../core/config/form-field-defaults';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  input,
  linkedSignal,
  viewChild,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { ActivatedRoute, NavigationEnd, Router, RouterLink } from '@angular/router';
import { combineLatest, filter, firstValueFrom, map, Observable, of } from 'rxjs';
import { APP_CONFIG } from '../../core/config/app-config.constants';
import { creditLines, credits, datasetCredit } from '../../core/data/download-credits';
import { formatNumber, formatPeriod, formatValue } from '../../core/i18n/format';
import { pluralCategory } from '../../core/i18n/locale';
import { lowerFirst } from '../../core/i18n/text';
import { CatalogStore } from '../../core/stores/catalog-store.service';
import { ContentStore } from '../../core/stores/content-store.service';
import { GeographyStore } from '../../core/stores/geography-store.service';
import { valueOf } from '../../core/stores/resource-value';
import { IndicatorOption, indicatorKey } from '../../interfaces/catalog';
import { GeoLevel } from '../../interfaces/geography';
import { IconComponent } from '../../shared/ui/icon/icon.component';
import { CopyLinkComponent } from '../../shared/ui/copy-link/copy-link.component';
import { SaveViewComponent } from '../../shared/ui/save-view/save-view.component';
import { focusIfLost } from '../../shared/ui/lost-focus';
import { LinkNoticeComponent } from '../../shared/ui/link-notice/link-notice.component';
import { PageHeaderComponent } from '../../shared/ui/page-header/page-header.component';
import { ViewStateComponent } from '../../shared/ui/view-state/view-state.component';
import { findLink } from '../../shared/url/app-links';
import { FindConditionComponent, OpChoice } from './condition/find-condition.component';
import { FindCatalog, IndicatorLoad } from './find-catalog.service';
import { findPlaces, FindResult, IndicatorValues, mostRestrictive } from './find-conditions';
import { exampleSearches, questionOf, ReadySearch, readyQuestions } from './find-examples';
import {
  conditionKey,
  decimalsOf,
  FIND_OPS,
  FindCondition,
  MAX_CONDITIONS,
  needsValue,
  parseFindQuery,
  usesParent,
  writeFindQuery,
} from './find-query';
import { conditionLine, joinedWithAnd, opLabel, OpWords, problemText } from './find-words';
import { FindMapComponent } from './map/find-map.component';
import { findNear, NearCondition, NearResult, writeNear } from './near/find-near';
import { FindNearComponent } from './near/find-near.component';
import { nearSearch } from './near/near-search';
import { nearCount, nearProblemText, nothingNear, unknownText } from './near/near-words';
import { FindResultsComponent } from './results/find-results.component';
import { FindColumn, FindRow } from './results/find-table';
import { rankDirection } from '../../shared/indicators/indicator-traits';
import { PointedPlace } from '../../shared/pointed-place/pointed-place.service';

/** Nothing loaded for a condition whose values failed or are missing: no place can be told. */
const NO_VALUES: IndicatorValues = {
  period: '',
  values: new Map(),
  countryValue: undefined,
  valueOf: () => undefined,
};

/**
 * Find places (`/find`, UX wave 7, ADR-0080): pick a level, add up to five conditions on published values (above or
 * below a number, the country's value or each place's parent's, in the highest or lowest tenth), joined with "and", each
 * on its indicator's latest period at the level; see the places that meet them all as a count, a map and a sortable
 * table with a CSV. Sensitive, categorical and modelled indicators are not offered (so no forbidden pair, ADR-0048).
 *
 * The address holds the search (`find-query.ts`): every change is written there and the page reads it back, so a shared
 * link reopens the same search; parts that cannot be used are left out with a notice. Only the latest year's file of
 * each indicator is loaded (`FindCatalog.load`). A search can also be made around a place (`near/`): within some km of
 * it, in a straight line. Parts: `condition/`, `near/`, `results/`, `map/`; README in this folder.
 */
@Component({
  selector: 'lx-find-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CopyLinkComponent,
    SaveViewComponent,
    FindConditionComponent,
    FindMapComponent,
    FindNearComponent,
    FindResultsComponent,
    IconComponent,
    LinkNoticeComponent,
    MatButtonModule,
    MatFormFieldModule,
    MatSelectModule,
    PageHeaderComponent,
    RouterLink,
    ViewStateComponent,
  ],
  providers: [PointedPlace, FORM_FIELD_DEFAULTS, FindCatalog],
  templateUrl: './find-page.component.html',
  styleUrl: './find-page.component.scss',
})
export class FindPageComponent {
  /** `?level=`: the level searched (query parameter). */
  readonly level = input<string>();
  /** `?c=`: the conditions, joined with commas (`find-query.ts`). */
  readonly c = input<string>();
  /** `?near=`: the place searched around and the kilometres (`near/find-near.ts`). */
  readonly near = input<string>();

  protected readonly catalog = inject(CatalogStore);
  private readonly geography = inject(GeographyStore);
  private readonly find = inject(FindCatalog);
  private readonly content = inject(ContentStore);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly appName = inject(APP_CONFIG).appName;

  protected readonly ready = computed(
    () => !!this.catalog.catalog() && this.geography.entities().length > 0,
  );
  protected readonly failed = computed(
    () => !!this.catalog.error() || !!this.geography.resource.error(),
  );

  private option(c: Pick<FindCondition, 'datasetId' | 'indicatorId'>): IndicatorOption | undefined {
    return this.find.option(c.datasetId, c.indicatorId);
  }

  /** The search the address holds, read once the catalog and the places are there. */
  private readonly parsed = computed(() => {
    if (!this.ready()) {
      return null;
    }
    const levels = this.find.levels();
    const asLevel = (l: string) => levels.find((x) => x === l);
    return parseFindQuery(this.level(), this.c(), {
      levels,
      defaultLevel: this.find.defaultLevel(),
      known: (d, i) => !!this.find.option(d, i),
      offered: (d, i, l) => {
        const o = this.find.option(d, i);
        const level = asLevel(l);
        return !!o && !!level && this.find.isOffered(o, level);
      },
      opOffered: (d, i, op, l) => {
        const o = this.find.option(d, i);
        const level = asLevel(l);
        return !!o && !!level && this.find.opOffered(o, op, level);
      },
      mayJoin: (kept, d, i) => {
        const o = this.find.option(d, i);
        return !!o && this.find.mayJoin(kept, o);
      },
    });
  });
  protected readonly levels = this.find.levels;
  protected readonly shownLevel = computed(
    () => this.levels().find((l) => l === this.parsed()?.level) ?? null,
  );
  protected readonly conditions = computed(() => this.parsed()?.conditions ?? []);

  /** The distance condition (`near/near-search.ts`): its state, the distances and the circle on the map. */
  protected readonly around = nearSearch(this.shownLevel, this.near);
  protected readonly centreLevel = this.find.centreLevel;

  /** The address's problems in words, until dismissed (back when the address changes). */
  protected readonly notices = linkedSignal(() => {
    const parsed = this.parsed();
    const level = lowerFirst(this.catalog.levelPlural(this.shownLevel()));
    return [
      ...(parsed?.problems ?? []).map((p) => problemText(p, level)),
      ...this.around.problems().map((p) => nearProblemText(p, level)),
    ];
  });

  private readonly places = computed(() => this.find.places(this.shownLevel()));
  private readonly parentLevel = computed(() => this.find.parentLevel(this.shownLevel()));
  private readonly words = computed<Omit<OpWords, 'direction'>>(() => ({
    country: this.geography.country()?.name ?? '',
    parentLevel: this.parentLevel() ? lowerFirst(this.catalog.levelName(this.parentLevel())) : '',
  }));
  protected readonly country = computed(() => this.words().country);
  protected readonly parentWord = computed(() => this.words().parentLevel);

  // Loading: each indicator once (two conditions may share one), only its latest year at the level.
  private readonly keys = computed(() => [...new Set(this.conditions().map(conditionKey))], {
    equal: (a, b) => a.join() === b.join(),
  });
  private readonly loads = rxResource({
    params: () => {
      const level = this.shownLevel();
      return level && this.keys().length > 0 ? { level, keys: this.keys() } : undefined;
    },
    stream: ({ params }) => this.loadAll(params.level, params.keys),
  });
  protected load(c: FindCondition): IndicatorLoad | undefined {
    return valueOf(this.loads)?.get(conditionKey(c));
  }
  private dataOf(c: FindCondition): IndicatorValues | null {
    const load = this.load(c);
    return !load || load.status === 'loading'
      ? null
      : load.status === 'loaded'
        ? load.data
        : NO_VALUES;
  }

  /** The result, once every condition's values and the distances are in (a failed one meets no place). */
  protected readonly result = computed<FindResult | NearResult | null>(() => {
    const conditions = this.conditions();
    const near = this.around.condition();
    const data = conditions.map((c) => this.dataOf(c));
    if ((conditions.length === 0 && !near) || data.some((d) => d === null)) {
      return null;
    }
    const values = data as IndicatorValues[];
    if (!near) {
      return findPlaces(this.places(), conditions, values);
    }
    const distances = this.around.distances();
    return distances && findNear(this.places(), near, distances, conditions, values);
  });
  protected readonly searching = computed(
    () =>
      (this.conditions().length > 0 || !!this.around.condition()) &&
      !this.result() &&
      !this.loads.error() &&
      !this.around.failed(),
  );
  /** The places the search tests: those within the distance, or every place of the level. */
  private readonly tested = computed(() => {
    const result = this.result();
    return result && 'within' in result ? result.within : this.places().length;
  });

  protected readonly countText = computed(() => {
    const result = this.result();
    const level = this.shownLevel();
    if (!result || !level) {
      return '';
    }
    const n = formatNumber(result.matches.length);
    const total = this.catalog.levelCount(level, this.tested());
    const near = this.around.words();
    if (near) {
      return nearCount(this.conditions().length > 0 ? result.matches.length : null, total, near);
    }
    if (pluralCategory(result.matches.length) === 'one') {
      return $localize`:Count of the places meeting a search when one does; n is 1, total e.g. 3,181 municipalities@@placeFinder.results.countOne:${n}:n: of ${total}:total: meets every condition`;
    }
    return $localize`:Count of the places meeting a search; n how many, total e.g. 3,181 municipalities@@placeFinder.results.count:${n}:n: of ${total}:total: meet every condition`;
  });

  /** With no match: the condition leaving out the most places, how many meet it and how many would without it. */
  protected readonly noMatch = computed(() => {
    const result = this.result();
    const near = this.around.words();
    if (near && this.tested() === 0) {
      return nothingNear(near);
    }
    const worst = result && result.matches.length === 0 ? mostRestrictive(result) : null;
    if (!worst) {
      return null;
    }
    const line = this.lineOf(this.conditions()[worst.index]);
    const met = formatNumber(worst.met);
    const total = formatNumber(this.tested());
    const first =
      pluralCategory(worst.met) === 'one'
        ? $localize`:Said when no place meets a search, naming the condition that leaves out the most places when one place meets it alone; met is 1, total how many places@@placeFinder.results.worstOne:“${line}:condition:” leaves out the most places: ${met}:met: of ${total}:total: meets it.`
        : $localize`:Said when no place meets a search, naming the condition that leaves out the most places; met how many meet it alone, total how many places@@placeFinder.results.worst:“${line}:condition:” leaves out the most places: ${met}:met: of ${total}:total: meet it.`;
    if (worst.without === null) {
      return first;
    }
    const without = formatNumber(worst.without);
    return `${first} ${$localize`:Said after the condition that leaves out the most places; count how many places would meet the other conditions@@placeFinder.results.without:Without it, ${without}:count: would meet the others.`}`;
  });

  // Each condition's menu, picker and words.
  private opsOf(c: FindCondition): OpChoice[] {
    const option = this.option(c);
    const level = this.shownLevel();
    if (!option || !level) {
      return [];
    }
    const words = { ...this.words(), direction: rankDirection(option.indicator) };
    return FIND_OPS.filter((op) => this.find.opOffered(option, op, level)).map((op) => ({
      op,
      label: opLabel(op, words),
    }));
  }
  /** Each condition's picker groups (never an indicator that would make a forbidden pair), tests and sources. */
  protected readonly views = computed(() => {
    const level = this.shownLevel();
    const conditions = this.conditions();
    return conditions.map((c, i) => ({
      groups: this.find.groups(
        level,
        conditions.filter((_, j) => j !== i),
      ),
      ops: this.opsOf(c),
      sources: this.sourcesOf(c),
      option: this.option(c),
    }));
  });
  /** The indicators a new condition may take. */
  private readonly newGroups = computed(() =>
    this.find.groups(this.shownLevel(), this.conditions()),
  );
  private sourcesOf(c: FindCondition) {
    return this.catalog.sources(this.option(c)?.dataset.sourceIds ?? []);
  }
  /** The ready-made questions of the country, at the finest level: a county has a doctor, a locality may not. */
  private readonly questions = computed(() => {
    const level = this.shownLevel();
    return level && level === this.centreLevel()
      ? readyQuestions(this.content.view('find-questions'), (c) => {
          const o = this.option(c);
          return !!o && this.find.isOffered(o, level) && this.find.opOffered(o, c.op, level);
        })
      : [];
  });
  /** The question the search is, with its note; undefined for a search of the reader's own. */
  protected readonly question = computed(() => questionOf(this.questions(), this.conditions()));

  private formatOf(c: FindCondition, least = 0): (value: number) => string {
    const indicator = this.option(c)?.indicator;
    const decimals = Math.max(indicator?.decimals ?? 0, least);
    return (v) => formatValue(v, indicator?.unit ?? '', decimals);
  }
  private lineOf(c: FindCondition): string {
    const option = this.option(c);
    const op = opLabel(c.op, { ...this.words(), direction: rankDirection(option?.indicator) });
    const value =
      needsValue(c.op) && c.value !== undefined
        ? c.value === 0
          ? formatNumber(0)
          : this.formatOf(c, decimalsOf(c.value))(c.value)
        : null;
    return conditionLine(option?.indicator.name ?? conditionKey(c), op, value);
  }
  protected readonly searchLine = computed(() =>
    joinedWithAnd([...this.conditions().map((c) => this.lineOf(c)), ...this.around.lines()]),
  );
  /** The name "Save view" offers: the level and the conditions. */
  protected readonly saveName = computed(() => {
    const level = this.shownLevel();
    return [level ? this.catalog.levelName(level) : '', this.searchLine()]
      .filter(Boolean)
      .join(': ');
  });

  // Results: the table's columns and rows, the CSV's notes.
  protected readonly columns = computed<FindColumn[]>(() =>
    this.conditions().map((c) => {
      const option = this.option(c);
      return {
        datasetId: c.datasetId,
        indicatorId: c.indicatorId,
        label: this.lineOf(c),
        name: option?.indicator.name ?? conditionKey(c),
        period: formatPeriod(this.dataOf(c)?.period ?? ''),
        unit: option?.indicator.unit ?? '',
        parent: usesParent(c.op),
        format: this.formatOf(c),
      };
    }),
  );
  /** Whether the Compare page takes the level's places: it has a file for each, and it is not the country itself. */
  protected readonly comparable = computed(() => {
    const level = this.shownLevel();
    return (
      !!level &&
      level !== this.geography.country()?.level &&
      !!this.catalog.country()?.places?.levels.includes(level)
    );
  });
  protected readonly rows = computed(() => this.rowsOf(this.result()?.matches ?? []));
  /** The places a missing value leaves open: counted and listed, never left out in silence. */
  protected readonly unknownRows = computed(() => this.rowsOf(this.result()?.unknown ?? []));
  protected readonly unknownText = computed(() =>
    unknownText(this.catalog.levelCount(this.shownLevel(), this.result()?.unknown.length ?? 0)),
  );
  private rowsOf(ids: readonly string[]): FindRow[] {
    const conditions = this.conditions();
    const byId = new Map(this.places().map((p) => [p.id, p] as const));
    const distances = this.around.condition() ? this.around.distances() : null;
    return ids.flatMap((id) => {
      const place = byId.get(id);
      if (!place) {
        return [];
      }
      const parentId = place.parentId ?? null;
      return [
        {
          id,
          name: place.name,
          parentId,
          parentName: parentId ? this.geography.name(parentId) : '',
          km: distances?.get(id),
          values: conditions.map((c) => this.dataOf(c)?.values.get(id)),
          flags: conditions.map((c) => {
            const load = this.load(c);
            return load?.status === 'loaded' ? load.flag(id) : null;
          }),
          parentValues: conditions.map((c) =>
            usesParent(c.op) && parentId ? this.dataOf(c)?.valueOf(parentId) : undefined,
          ),
        },
      ];
    });
  }
  protected readonly parentHeading = computed(() =>
    this.parentLevel() ? this.catalog.levelName(this.parentLevel()) : '',
  );
  protected readonly csvName = computed(() => `find-places-${this.shownLevel() ?? ''}.csv`);
  protected readonly csvNotes = computed(() => {
    const level = this.shownLevel();
    const search = this.searchLine();
    const places = this.catalog.levelPlural(level);
    const datasets = [...new Set(this.conditions().map((c) => c.datasetId))];
    const parts = datasets.flatMap((id) => {
      const dataset = this.catalog.dataset(id);
      return dataset
        ? [
            datasetCredit(dataset, this.catalog.sources(dataset.sourceIds), {
              appName: this.appName,
              indicatorIds: this.conditions()
                .filter((c) => c.datasetId === id)
                .map((c) => c.indicatorId),
              levelName: (l) => this.catalog.levelName(l),
            }),
          ]
        : [];
    });
    return [
      $localize`:CSV note of the Find places download; places the level's plural, search the conditions in words@@placeFinder.csv.search:${places}:places: meeting every condition: ${search}:search:. Each value is the indicator's latest published period at this level.`,
      ...(this.unknownRows().length > 0 ? [this.unknownText()] : []),
      ...this.around.note(),
      ...creditLines(credits([...parts, ...this.around.credits()], this.appName)),
    ];
  });
  protected readonly mapLabel = computed(() => {
    const places = this.catalog.levelPlural(this.shownLevel());
    return $localize`:Accessible name of the list of places of the results map; places the level's plural@@placeFinder.map.label:${places}:places: and whether each meets every condition`;
  });

  /** The empty state's searches: the country's questions where it has any, else some from its featured indicators. */
  protected readonly examples = computed(() => {
    const level = this.shownLevel();
    const near = this.around.condition();
    const ready = this.questions().length > 0 ? this.questions() : this.featuredSearches();
    return ready.map((search) => ({
      ...search,
      line: search.title ? joinedWithAnd(search.conditions.map((c) => this.lineOf(c))) : '',
      title: search.title || joinedWithAnd(search.conditions.map((c) => this.lineOf(c))),
      link: findLink(writeFindQuery(level, search.conditions, near && writeNear(near))),
    }));
  });
  private featuredSearches(): ReadySearch[] {
    const level = this.shownLevel();
    const featured = this.catalog.featured();
    if (!level || !featured) {
      return [];
    }
    const refs = [...featured.kpis, ...featured.rankings];
    return exampleSearches(refs, (ref) => {
      const o = this.find.option(ref.datasetId, ref.indicatorId);
      return {
        offered: !!o && this.find.isOffered(o, level),
        country: !!o && this.find.opOffered(o, 'gt-country', level),
        parent: !!o && this.find.opOffered(o, 'gt-parent', level),
      };
    }).map((conditions) => ({ title: '', note: '', conditions }));
  }

  protected readonly maxConditions = MAX_CONDITIONS;
  protected readonly canAdd = computed(
    () => this.conditions().length < MAX_CONDITIONS && this.newGroups().length > 0,
  );

  protected levelLabel(level: GeoLevel): string {
    return this.catalog.levelPlural(level);
  }

  protected setLevel(level: GeoLevel): void {
    void this.write(level, this.conditions());
  }

  /** A new condition: the first featured indicator not searched yet (else the picker's first), its highest tenth. */
  protected addCondition(): void {
    const used = new Set(this.conditions().map(conditionKey));
    const offered = this.newGroups().flatMap((g) => g.items.map((i) => i.value));
    const featured = this.catalog.featured();
    const preferred = [...(featured?.kpis ?? []), ...(featured?.rankings ?? [])]
      .map(indicatorKey)
      .filter((k) => offered.includes(k));
    const key = [...preferred, ...offered].find((k) => !used.has(k)) ?? offered[0];
    const [datasetId, indicatorId] = key?.split('/') ?? [];
    if (datasetId && indicatorId) {
      void this.write(this.shownLevel(), [
        ...this.conditions(),
        { datasetId, indicatorId, op: 'top-tenth' },
      ]);
    }
  }

  protected updateCondition(index: number, condition: FindCondition): void {
    const option = this.option(condition);
    const level = this.shownLevel();
    // A new indicator keeps the test when it is offered for it, else takes the highest tenth.
    const kept =
      option && level && this.find.opOffered(option, condition.op, level)
        ? condition
        : {
            datasetId: condition.datasetId,
            indicatorId: condition.indicatorId,
            op: 'top-tenth' as const,
          };
    void this.write(
      level,
      this.conditions().map((c, i) => (i === index ? kept : c)),
    );
  }

  protected removeCondition(index: number): void {
    const rest = this.conditions().filter((_, i) => i !== index);
    this.focusAddAfter(this.write(this.shownLevel(), rest));
  }

  protected clear(): void {
    this.focusAddAfter(this.write(this.shownLevel(), [], null));
  }

  protected setNear(near: NearCondition | null): void {
    void focusIfLost(
      this.write(this.shownLevel(), this.conditions(), near),
      () => this.nearControl()?.element(),
      this.injector,
    );
  }

  /** An example was followed, and its link is gone: on to the place to search around, else to its conditions. */
  protected opened(): void {
    const arrived = firstValueFrom(
      this.router.events.pipe(filter((e) => e instanceof NavigationEnd)),
    );
    void focusIfLost(
      arrived,
      () =>
        this.around.offered() ? this.nearControl()?.element() : this.addButton()?.nativeElement,
      this.injector,
    );
  }

  private readonly nearControl = viewChild(FindNearComponent);
  private readonly injector = inject(Injector);
  private readonly addButton = viewChild('addButton', { read: ElementRef<HTMLElement> });
  private focusAddAfter(change: Promise<boolean>): void {
    void focusIfLost(change, () => this.addButton()?.nativeElement, this.injector);
  }

  private write(
    level: GeoLevel | null,
    conditions: readonly FindCondition[],
    near: NearCondition | null = this.around.condition(),
  ): Promise<boolean> {
    return this.router.navigate([], {
      relativeTo: this.route,
      queryParams: {
        level: null,
        c: null,
        ...writeFindQuery(level, conditions, near && writeNear(near)),
      },
      replaceUrl: true,
    });
  }

  private loadAll(
    level: GeoLevel,
    keys: readonly string[],
  ): Observable<Map<string, IndicatorLoad>> {
    return combineLatest(
      keys.map((key) => {
        const [datasetId, indicatorId] = key.split('/');
        const option = this.find.option(datasetId, indicatorId);
        const load: Observable<IndicatorLoad> = option
          ? this.find.load(option, level)
          : of({ status: 'error' });
        return load.pipe(map((l) => [key, l] as const));
      }),
    ).pipe(map((entries) => new Map(entries)));
  }
}
