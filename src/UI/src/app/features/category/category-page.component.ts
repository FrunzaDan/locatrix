import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  untracked,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { Title } from '@angular/platform-browser';
import { Router, RouterLink } from '@angular/router';
import { APP_CONFIG } from '../../core/config/app-config.constants';
import { LocatrixDataSource } from '../../core/data/data-source.service';
import { formatNumber, formatPeriod } from '../../core/i18n/format';
import { listInWords, lowerFirst } from '../../core/i18n/text';
import { CatalogStore } from '../../core/stores/catalog-store.service';
import { GeographyStore } from '../../core/stores/geography-store.service';
import { valueOf } from '../../core/stores/resource-value';
import { LinkSide } from '../../interfaces/links';
import { categoryIcon } from '../../shared/indicators/data-icons';
import { isForbiddenPair } from '../../shared/indicators/indicator-traits';
import { AppLink, categoryLink } from '../../shared/url/app-links';
import { IconComponent } from '../../shared/ui/icon/icon.component';
import { reducedMotion } from '../../shared/ui/motion';
import { SourceChipComponent } from '../../shared/ui/source-chip/source-chip.component';
import { ViewStateComponent } from '../../shared/ui/view-state/view-state.component';
import { allLinksLink, categoryLinks } from './category-links';
import {
  categoryCounts,
  datasetGroups,
  keyValues,
  latestYear,
  mapLevel,
  resolveCategoryPage,
} from './category-page';
import { CategoryConceptsComponent } from './concepts/category-concepts.component';
import { CategoryDatasetsComponent } from './datasets/category-datasets.component';
import { KeyMapCardComponent } from '../../shared/map/key-map/key-map-card.component';
import { CategoryLinksComponent } from './links/category-links.component';
import {
  MorphLinkDirective,
  PageTitleDirective,
} from '../../shared/ui/view-transition/view-transition.directives';
import { OnThisPageComponent } from '../../shared/ui/on-this-page/on-this-page.component';
import { PointedPlace } from '../../shared/pointed-place/pointed-place.service';

/** One number of the hero, with where it leads. */
interface HeroStat {
  readonly key: string;
  readonly value: string;
  readonly label: string;
  readonly link: AppLink | null;
  /** A section of this page the number scrolls to (instead of a link); null: none. */
  readonly target?: string;
}

/**
 * A category's page, `/categories/<id>` (UX wave 3, ADR-0079): the hero (icon, name, parent, counts read from the
 * catalog, sub-categories), small maps of up to six key values at one level (`shared/map/key-map/`, drawn as SVG by
 * `lx-small-map`), what its figures measure (`concepts/`, ADR-0100), the datasets grouped by sub-category (`datasets/`) and the strongest links the build found with
 * other categories (`links/`). An old id (an alias) opens the category that took its place; an unknown one says so
 * and links to the categories that exist.
 */
@Component({
  selector: 'lx-category-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    OnThisPageComponent,
    MorphLinkDirective,
    PageTitleDirective,
    CategoryConceptsComponent,
    CategoryDatasetsComponent,
    CategoryLinksComponent,
    IconComponent,
    KeyMapCardComponent,
    RouterLink,
    SourceChipComponent,
    ViewStateComponent,
  ],
  providers: [PointedPlace],
  templateUrl: './category-page.component.html',
  styleUrl: './category-page.component.scss',
})
export class CategoryPageComponent {
  protected readonly catalog = inject(CatalogStore);
  private readonly geography = inject(GeographyStore);
  private readonly dataSource = inject(LocatrixDataSource);
  private readonly router = inject(Router);
  private readonly title = inject(Title);
  private readonly appName = inject(APP_CONFIG).appName;

  /** The category id from the route. */
  readonly id = input.required<string>();

  protected readonly icon = categoryIcon;
  protected readonly categoryLink = categoryLink;

  private readonly usedIds = computed(() => [
    ...new Set([
      ...this.catalog.datasets().map((d) => d.category),
      ...this.catalog.overlays().map((o) => o.category),
    ]),
  ]);
  protected readonly resolution = computed(() =>
    resolveCategoryPage(this.id(), this.catalog.categoryInfos(), this.usedIds()),
  );
  /** The category shown; null while the catalog loads, for an unknown id and while an old id is redirected. */
  protected readonly categoryId = computed(() => {
    const r = this.resolution();
    return this.catalog.catalog() && r.kind === 'found' ? r.id : null;
  });
  protected readonly unknown = computed(
    () => !!this.catalog.catalog() && this.resolution().kind === 'unknown',
  );

  /** The catalog's name for the category, else its id. */
  readonly name = computed(() => this.catalog.categoryName(this.categoryId() ?? this.id()));
  private readonly info = computed(() =>
    this.catalog.categoryInfos().find((c) => c.id === this.categoryId()),
  );
  /** The parent of a sub-category, when the catalog names it. */
  protected readonly parent = computed(() => {
    const parent = this.info()?.parent;
    return parent && this.catalog.categoryInfos().some((c) => c.id === parent) ? parent : null;
  });
  protected readonly children = computed(() =>
    this.catalog.categoryInfos().filter((c) => c.parent === this.categoryId()),
  );
  /** Top-level categories, for the not-found state. */
  protected readonly topCategories = computed(() =>
    this.catalog.categoryInfos().filter((c) => !c.parent),
  );

  protected readonly scope = computed(() => {
    const id = this.categoryId();
    return id ? this.catalog.categoryScope(id) : [];
  });
  private readonly datasets = computed(() => {
    const scope = new Set(this.scope());
    return this.catalog.datasets().filter((d) => scope.has(d.category));
  });
  private readonly overlays = computed(() => {
    const scope = new Set(this.scope());
    return this.catalog.overlays().filter((o) => scope.has(o.category));
  });
  protected readonly counts = computed(() =>
    categoryCounts(this.datasets(), this.overlays(), this.catalog.boundaryLevels()),
  );
  protected readonly sources = computed(() => this.catalog.sources(this.counts().sources));
  protected readonly stats = computed<HeroStat[]>(() => {
    const c = this.counts();
    const overlays = this.overlays();
    const stats: HeroStat[] = [
      {
        key: 'datasets',
        value: formatNumber(c.datasets),
        label: $localize`:Hero of a category's page, label under the number of its datasets@@categoryPage.hero.datasets:Datasets`,
        link: null,
        target: 'category-datasets',
      },
      {
        key: 'indicators',
        value: formatNumber(c.indicators),
        label: $localize`:Hero of a category's page, label under the number of its indicators@@categoryPage.hero.indicators:Indicators`,
        link: { commands: ['/datasets'], queryParams: { category: this.categoryId() ?? '' } },
      },
      {
        key: 'levels',
        value: formatNumber(c.levels.length),
        label: $localize`:Hero of a category's page, label under the number of levels of places with boundaries its data covers@@categoryPage.hero.levels:Levels of places`,
        link: null,
      },
      {
        key: 'sources',
        value: formatNumber(c.sources.length),
        label: $localize`:Hero of a category's page, label under the number of its sources@@categoryPage.hero.sources:Sources`,
        link: null,
      },
    ];
    if (overlays.length > 0) {
      stats.push({
        key: 'overlays',
        value: formatNumber(overlays.length),
        label: $localize`:Hero of a category's page, label under the number of its map layers (points, lines, areas), linking to God's Eye@@categoryPage.hero.overlays:Map layers`,
        link: {
          commands: ['/gods-eye'],
          queryParams: { overlays: overlays.map((o) => o.id).join(',') },
        },
      });
    }
    return stats;
  });
  /** "counties and municipalities": the levels with boundaries the datasets have values at. */
  protected readonly levelNames = computed(() =>
    listInWords(this.counts().levels.map((l) => lowerFirst(this.catalog.levelPlural(l)))),
  );
  protected readonly latest = computed(() => {
    const period = this.counts().latestPeriod;
    return period ? formatPeriod(period) : null;
  });

  // Small maps: the level, the key values, the level's boundaries (loaded once for every map).
  protected readonly level = computed(() =>
    mapLevel(
      this.catalog.boundaryLevels().map((id) => ({
        id,
        places: this.geography.entities().filter((e) => e.level === id).length,
        tiled: !!this.catalog.boundaryTiles(id),
      })),
    ),
  );
  protected readonly keys = computed(() => {
    const level = this.level();
    const latest = latestYear(this.catalog.datasets());
    return level && latest !== null ? keyValues(this.datasets(), level, latest) : [];
  });
  private readonly boundaries = rxResource({
    params: () => (this.keys().length > 0 ? (this.level() ?? undefined) : undefined),
    stream: ({ params }) => this.geography.boundaries(params),
  });
  protected readonly features = computed(() => valueOf(this.boundaries)?.features ?? []);
  protected readonly boundariesLoading = computed(() => this.boundaries.isLoading());
  protected readonly boundariesFailed = computed(() => !!this.boundaries.error());
  protected readonly boundarySources = computed(() => {
    const level = this.level();
    const source = level ? this.catalog.boundarySource(level) : undefined;
    return source ? [source] : [];
  });
  protected readonly levelPlural = computed(() =>
    lowerFirst(this.catalog.levelPlural(this.level())),
  );
  protected readonly mapsSubtitle = computed(() => {
    const places = this.levelPlural();
    return $localize`:Under the heading of a category's small maps; places is the plural of the level drawn, in lower case@@categoryPage.maps.subtitle:By ${places}:places:, each at its latest period. Click a place to open its page.`;
  });
  protected readonly mapsRule = computed(() => {
    const places = this.levelPlural();
    return $localize`:How a category's page picks its small maps; places is the plural of the level drawn, in lower case@@categoryPage.maps.rule:Up to six values, one per dataset, with values by ${places}:places: (the level with the most places whose boundaries come as one file). The order: population first (one map at most), then values where one side is better, rates and shares, long and recent series, and values the source publishes at that level. Sensitive, categorical and modelled values are never picked. Each map is coloured as Explore colours it: red only for worse, where the catalog says which side is better.`;
  });

  protected readonly groups = computed(() => {
    const id = this.categoryId();
    return id ? datasetGroups(id, this.catalog.categoryInfos(), this.datasets()) : [];
  });

  // Links found with other categories.
  private readonly linksFile = rxResource({
    params: () => this.categoryId() ?? undefined,
    stream: () => this.dataSource.links(),
  });
  protected readonly linksLoading = computed(() => this.linksFile.isLoading());
  protected readonly linksFailed = computed(() => !!this.linksFile.error());
  protected readonly links = computed(() =>
    categoryLinks(valueOf(this.linksFile), {
      countryCode: this.geography.countryCode,
      categoryOf: (id) => this.catalog.dataset(id)?.category ?? null,
      scope: this.scope(),
      forbidden: (a, b) => isForbiddenPair(this.indicatorOf(a), this.indicatorOf(b)),
    }),
  );
  protected readonly allLinks = computed(() => allLinksLink(this.scope()));

  constructor() {
    // An old id opens the category that took its place, without a history entry.
    effect(() => {
      const r = this.resolution();
      if (this.catalog.catalog() && r.kind === 'moved') {
        untracked(
          () => void this.router.navigate(categoryLink(r.id).commands, { replaceUrl: true }),
        );
      }
    });
    effect(() => {
      if (this.categoryId()) {
        const name = this.name();
        const app = this.appName;
        this.title.setTitle(
          $localize`:Browser tab title of a category's page, e.g. Health · Clar@@categoryPage.page.documentTitle:${name}:category: · ${app}:app:`,
        );
      }
    });
  }

  /** Scrolls to a section of the page and moves the focus to its heading. */
  protected scrollTo(id: string): void {
    const heading = document.getElementById(id);
    heading?.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'start' });
    heading?.focus({ preventScroll: true });
  }

  private indicatorOf(side: LinkSide) {
    return this.catalog.indicatorOption({
      datasetId: side.datasetId,
      indicatorId: side.indicatorId,
    })?.indicator;
  }
}
