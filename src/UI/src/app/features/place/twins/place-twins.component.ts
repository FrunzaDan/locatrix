import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
  signal,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { catchError, forkJoin, map, Observable, of, switchMap } from 'rxjs';
import { APP_CONFIG } from '../../../core/config/app-config.constants';
import { LocatrixDataSource } from '../../../core/data/data-source.service';
import { formatNumber, formatPeriod, formatValue } from '../../../core/i18n/format';
import { lowerFirst } from '../../../core/i18n/text';
import { CatalogStore } from '../../../core/stores/catalog-store.service';
import { PlaceStore } from '../../../core/stores/place-store.service';
import { valueOf } from '../../../core/stores/resource-value';
import { IndicatorOption, parseIndicatorKey } from '../../../interfaces/catalog';
import { GeoEntity } from '../../../interfaces/geography';
import { PlaceArtifact } from '../../../interfaces/place';
import { FlaggedPoint, flaggedSeries } from '../../../shared/analytics/flags';
import { ObservationStore } from '../../../shared/analytics/observation-store.service';
import { placeFileSeries } from '../../../shared/analytics/place-file-profile';
import {
  LineChartComponent,
  LineSeries,
} from '../../../shared/charts/line-chart/line-chart.component';
import { filterGroups, groupIndicators } from '../../../shared/indicators/indicator-groups';
import { IndicatorSelectComponent } from '../../../shared/indicators/indicator-select/indicator-select.component';
import {
  isCategorical,
  hasNeutralColours,
  traitNotes,
} from '../../../shared/indicators/indicator-traits';
import { compareLink, placeLink } from '../../../shared/url/app-links';
import { IconComponent } from '../../../shared/ui/icon/icon.component';
import { SourceChipComponent } from '../../../shared/ui/source-chip/source-chip.component';
import { ViewStateComponent } from '../../../shared/ui/view-state/view-state.component';
import { reducedMotion } from '../../../shared/ui/motion';
import { holdInView } from '../hold-in-view';
import { whenVisible } from '../when-visible';
import { defaultTwinIndicator, pathSource, placeTwins, twinColors, twinsPartOf } from './twins';
import { PlacePreviewDirective } from '../../../shared/place-preview/place-preview.directive';
import { VersusLinkComponent } from '../versus/versus-link/versus-link.component';
import { MorphLinkDirective } from '../../../shared/ui/view-transition/view-transition.directives';
import { ScrollHintDirective } from '../../../shared/ui/scroll-hint/scroll-hint.directive';
import { PlaceNames } from '../../../shared/geography/place-names';

/** One basis column of the table: the indicator and the period the build used. */
interface BasisColumn {
  readonly key: string;
  readonly label: string;
  readonly option: IndicatorOption | undefined;
}

/**
 * "Places that started alike" (ADR-0066, wave 20b A2): the places of the same level whose start, at the country's start
 * year, was nearest to this place's on the published basis (`twins/<CC>/<level>.json`), with their start values and
 * distance, each linking to its page; then the paths of one indicator the reader picks (the first headline indicator
 * by default), read from the dataset when it is small and from the places' files otherwise. Ask and point (ADR-0048
 * amendment): no verdict, no rank; a sensitive indicator's lines are neutral. Nothing is shown where the country
 * publishes no twins for the level. The level's file (for a level split per parent, its index and the part of the
 * place's parent: a municipality loads its county's part only) loads only when the section nears the viewport
 * (`whenVisible`).
 */
@Component({
  selector: 'lx-place-twins',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ScrollHintDirective,
    MorphLinkDirective,
    PlacePreviewDirective,
    RouterLink,
    IconComponent,
    IndicatorSelectComponent,
    LineChartComponent,
    SourceChipComponent,
    ViewStateComponent,
    VersusLinkComponent,
  ],
  templateUrl: './place-twins.component.html',
  styleUrl: './place-twins.component.scss',
})
export class PlaceTwinsComponent {
  /** The page's place. */
  readonly place = input.required<GeoEntity>();
  /** The place's own file, already loaded by the page: its path is read from it. */
  readonly file = input<PlaceArtifact | null | undefined>(null);
  /** Scroll to the section once it shows (a link asked for it: `?twins`, from Analytics). */
  readonly reveal = input(false);

  private readonly dataSource = inject(LocatrixDataSource);
  private readonly catalog = inject(CatalogStore);
  private readonly placeNames = inject(PlaceNames);
  private readonly places = inject(PlaceStore);
  private readonly observations = inject(ObservationStore);
  private readonly countryCode = inject(APP_CONFIG).defaultCountry;

  /**
   * Set when the section nears the viewport (or a link asked for it): only then is the level's file loaded, and for a
   * level split per parent (wave F2) the part of the place's parent.
   */
  private readonly wanted = signal(false);
  private readonly twinsFile = rxResource({
    params: () =>
      this.wanted() || this.reveal()
        ? { level: this.place().level, parentId: this.place().parentId }
        : undefined,
    stream: ({ params }) =>
      this.dataSource.twins(this.countryCode, params.level).pipe(
        switchMap((file) => {
          const part = twinsPartOf(file, params.parentId);
          return part ? this.dataSource.twinsPart(part) : of(file);
        }),
      ),
  });
  private readonly artifact = computed(() => valueOf(this.twinsFile));
  protected readonly loading = computed(() => this.twinsFile.isLoading());
  protected readonly view = computed(() => {
    const artifact = this.artifact();
    return artifact ? placeTwins(artifact, this.place().id) : undefined;
  });
  /** The places of the level in the plural, e.g. "counties". */
  protected readonly levelPlural = computed(() =>
    lowerFirst(this.catalog.levelPlural(this.place().level)),
  );
  protected readonly startYear = computed(() => String(this.artifact()?.startYear ?? ''));
  protected readonly basisCount = computed(() => formatNumber(this.artifact()?.basis.length));

  protected readonly columns = computed<BasisColumn[]>(() =>
    (this.view()?.basis ?? []).map((b) => {
      const option = this.catalog.indicatorOption(b);
      return {
        key: `${b.datasetId}/${b.indicatorId}`,
        label: `${option?.indicator.name ?? b.indicatorId} (${formatPeriod(b.period)})`,
        option,
      };
    }),
  );
  protected readonly rows = computed(() => {
    const v = this.view();
    return v?.kind === 'twins' ? v.rows : [];
  });
  /** The basis datasets' sources, once each. */
  protected readonly basisSources = computed(() =>
    this.catalog.sources([
      ...new Set(this.columns().flatMap((c) => c.option?.dataset.sourceIds ?? [])),
    ]),
  );

  /** Indicators published at the level, without category codes (they make no line). */
  protected readonly groups = computed(() =>
    filterGroups(
      groupIndicators(this.catalog.indicatorOptions(), this.place().level),
      (key) => !isCategorical(this.catalog.indicatorOption(parseIndicatorKey(key))?.indicator),
    ),
  );
  private readonly picked = signal<string | null>(null);
  protected readonly indicatorKey = computed(() => {
    const offered = this.groups().flatMap((g) => g.items.map((i) => i.value));
    const picked = this.picked();
    if (picked && offered.includes(picked)) {
      return picked;
    }
    const featured = this.catalog.featured();
    return defaultTwinIndicator(
      offered,
      [...(featured?.kpis ?? []), ...(featured?.rankings ?? [])],
      this.view()?.basis ?? [],
    );
  });
  protected readonly option = computed(() =>
    this.catalog.indicatorOption(parseIndicatorKey(this.indicatorKey() ?? '')),
  );
  protected readonly notes = computed(() => traitNotes(this.option()?.indicator));
  /** Analytics → Compare with these places and the picked indicator. */
  protected readonly compare = computed(() => {
    const o = this.option();
    return o ? compareLink(o.ref, this.ids()) : null;
  });
  protected readonly pathSources = computed(() =>
    this.catalog.sources(this.option()?.dataset.sourceIds ?? []),
  );

  private readonly ids = computed(() => this.rows().map((r) => r.id));
  private readonly paths = rxResource({
    params: () => {
      const option = this.option();
      const ids = this.ids();
      return option && ids.length > 0 ? { option, ids, level: this.place().level } : undefined;
    },
    stream: ({ params }) => this.loadPaths(params.option, params.ids, params.level),
  });
  protected readonly pathsLoading = computed(() => this.paths.isLoading());
  protected readonly pathsFailed = computed(() => !!this.paths.error());
  protected readonly series = computed<LineSeries[]>(() => {
    const paths = valueOf(this.paths);
    if (!paths) {
      return [];
    }
    const colors = twinColors(this.ids().length, hasNeutralColours(this.option()?.indicator));
    return this.ids()
      .map((id, i) => ({ id, name: this.name(id), color: colors[i], points: paths.get(id) ?? [] }))
      .filter((s) => s.points.length > 0);
  });
  /** First and latest value of each line, for the table under the chart (in the twins' order, never by value). */
  protected readonly ends = computed(() => {
    const o = this.option();
    return this.series().map((s) => {
      const first = s.points[0];
      const last = s.points[s.points.length - 1];
      const value = (v: number) =>
        formatValue(v, o?.indicator.unit ?? '', o?.indicator.decimals ?? 0);
      return {
        id: s.id,
        name: s.name,
        first: `${value(first.value)} (${formatPeriod(first.period)})`,
        last: `${value(last.value)} (${formatPeriod(last.period)})`,
      };
    });
  });

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  private revealed = false;

  constructor() {
    afterNextRender(() => {
      const stop = whenVisible(this.host.nativeElement, () => this.wanted.set(true));
      this.destroyRef.onDestroy(stop);
    });
    effect(() => {
      if (!this.reveal() || this.revealed || !this.view()) {
        return;
      }
      this.revealed = true;
      // Held at the top a moment: the representation above it can load later and push it down.
      afterNextRender(
        () => this.destroyRef.onDestroy(holdInView(this.host.nativeElement, !reducedMotion())),
        { injector: this.injector },
      );
    });
  }

  protected pick(key: string): void {
    this.picked.set(key);
  }

  protected name(id: string): string {
    return this.placeNames.name(id);
  }

  protected link(id: string): readonly unknown[] {
    return placeLink(id).commands;
  }

  protected cell(row: { readonly values: readonly number[] }, index: number): string {
    const option = this.columns()[index]?.option;
    return formatValue(
      row.values[index],
      option?.indicator.unit ?? '',
      option?.indicator.decimals ?? 0,
    );
  }

  protected distance(value: number | null): string {
    return formatNumber(value, 1);
  }

  /**
   * Each place's points of the indicator: from the dataset when it is small (`pathSource`), else from the places' own
   * files (the page's file for the place itself); a file of another dataset version falls back to the dataset.
   */
  private loadPaths(
    option: IndicatorOption,
    ids: readonly string[],
    level: GeoEntity['level'],
  ): Observable<ReadonlyMap<string, FlaggedPoint[]>> {
    const fromDataset = () =>
      this.observations
        .index(option.dataset.id)
        .pipe(
          map(
            (index) =>
              new Map(
                ids.map((id) => [
                  id,
                  flaggedSeries(index, option.dataset, option.indicator.id, id),
                ]),
              ),
          ),
        );
    if (pathSource(option.dataset.observationCount) === 'dataset') {
      return fromDataset();
    }
    const own = this.file();
    return forkJoin(
      ids.map((id) =>
        own && own.id === id
          ? of(own)
          : this.places.place(level, id).pipe(catchError(() => of(null))),
      ),
    ).pipe(
      switchMap((files) => {
        const series = files.map((f) =>
          f ? placeFileSeries(f, option.dataset, option.indicator.id) : null,
        );
        return series.every((s) => s !== null)
          ? of(new Map(ids.map((id, i) => [id, series[i]!])))
          : fromDataset();
      }),
    );
  }
}
