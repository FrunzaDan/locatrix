import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { DOCUMENT, NgTemplateOutlet } from '@angular/common';
import { rxResource, toSignal } from '@angular/core/rxjs-interop';
import { catchError, filter, forkJoin, map, of } from 'rxjs';
import { Title } from '@angular/platform-browser';
import { NavigationEnd, Router, RouterLink } from '@angular/router';
import { MatButton } from '@angular/material/button';
import { APP_CONFIG } from '../../core/config/app-config.constants';
import { ContentStore } from '../../core/stores/content-store.service';
import { placeLink } from '../../shared/url/app-links';
import { GeoEntity } from '../../interfaces/geography';
import { CatalogStore } from '../../core/stores/catalog-store.service';
import { LocatrixDataSource } from '../../core/data/data-source.service';
import { GeographyStore } from '../../core/stores/geography-store.service';
import { PlaceStore } from '../../core/stores/place-store.service';
import { formatDate, formatNumber, formatPercent, formatPeriod } from '../../core/i18n/format';
import { placeHeadlines, STAND_OUT_MIN_PEERS, STAND_OUT_SHARE } from './place-file';
import {
  AncestorPlace,
  ancestorsToLoad,
  placeChecks,
  placeSections,
  sectionDatasets,
} from './place-sections';
import { categoryIcon } from '../../shared/indicators/data-icons';
import { isRanked } from '../../shared/indicators/indicator-traits';
import { appLanguage } from '../../core/i18n/locale';
import { builtTabs, followTabChanges, openTabOfFragment, watchPrint } from './place-tab-effects';
import { localiseChecks } from '../../shared/analytics/two-source-checks';
import { valueOf } from '../../core/stores/resource-value';
import { listInWords, lowerFirst } from '../../core/i18n/text';
import { PlaceHeaderActionsComponent } from './header-actions/place-header-actions.component';
import { DataDisclaimerComponent } from '../../shared/ui/data-disclaimer/data-disclaimer.component';
import { IconComponent } from '../../shared/ui/icon/icon.component';
import { PageHeaderComponent } from '../../shared/ui/page-header/page-header.component';
import { SourceAttributionComponent } from '../../shared/ui/source-attribution/source-attribution.component';
import { SourceChipComponent } from '../../shared/ui/source-chip/source-chip.component';
import { TabBarComponent } from '../../shared/ui/tab-bar/tab-bar.component';
import { ViewStateComponent } from '../../shared/ui/view-state/view-state.component';
import { PlaceRepresentationComponent } from './representation/place-representation.component';
import { PlaceTwinsComponent } from './twins/place-twins.component';
import { PlaceStandoutsComponent } from './standouts/place-standouts.component';
import { PlaceInsideMapsComponent } from './inside-maps/place-inside-maps.component';
import { PlaceNearbyComponent } from '../../shared/map/nearby-points/place-nearby.component';
import { ChildPlace, PlaceChildrenTableComponent } from './place-children-table.component';
import { Crumb, PlaceBreadcrumbsComponent } from './place-breadcrumbs.component';
import {
  activeTab,
  AROUND_TAB,
  DATA_TAB,
  OVERVIEW_TAB,
  placeDocumentTitle,
  placeTabs,
  STAND_OUT_TAB,
  tabQuery,
  VERSUS_TAB,
} from './place-tabs';
import { VersusLinkComponent } from './versus/versus-link/versus-link.component';
import { VersusPanelComponent } from './versus/versus-panel.component';
import { pageVersus, versusTabName } from './versus/versus-effects';
import { PlaceOverviewComponent, OverviewHeadline } from './overview/place-overview.component';
import { categoryHighlights, rankProfile } from './overview/place-overview';
import { RankPlotComponent } from './overview/rank-plot.component';
import { placeCardFooters } from './place-card-footers';
import {
  categoryCountText,
  categoryKeyRows,
  childGroups,
  sectionDatasetLinks,
  standOutRows,
  standOutViews,
} from './place-tab-views';
import { PageTabsService } from '../../core/stores/page-tabs.service';
import { exportPlaceCsv } from './place-csv-export';
import { PlaceJsonExportComponent } from './json-export/place-json-export.component';
import { checkFound, checkSide } from './place-checks-view';
import { datasetView, PlaceViewContext } from './place-row-view';
import { CheckView, ChildGroup, SectionView, StandOutView } from './place-page.views';
import { PlaceDatasetComponent } from './place-dataset.component';
import { ImageExportComponent } from '../../shared/export/image-export/image-export.component';
import { PlacePreviewDirective } from '../../shared/place-preview/place-preview.directive';
import { PlaceNames } from '../../shared/geography/place-names';

/**
 * A place's page (`/places/:id`, roadmap D1): everything the published datasets say about one place, read from its
 * place file (ADR-0037): headline values, every indicator by category with its period, flag, verdict against its
 * reference, rank, percentile and rank among places of a similar size, a sparkline of its series, where it stands
 * out, its neighbours and the places inside it, the datasets without a value, the sources and the downloads. A
 * former id opens the current place; without place files for the level the page says so and links to the maps.
 */
@Component({
  selector: 'lx-place-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    PlacePreviewDirective,
    ImageExportComponent,
    RouterLink,
    MatButton,
    NgTemplateOutlet,
    PlaceHeaderActionsComponent,
    PlaceJsonExportComponent,
    DataDisclaimerComponent,
    IconComponent,
    PageHeaderComponent,
    PlaceBreadcrumbsComponent,
    PlaceChildrenTableComponent,
    PlaceDatasetComponent,
    PlaceInsideMapsComponent,
    PlaceNearbyComponent,
    PlaceRepresentationComponent,
    PlaceTwinsComponent,
    PlaceStandoutsComponent,
    TabBarComponent,
    PlaceOverviewComponent,
    RankPlotComponent,
    SourceAttributionComponent,
    SourceChipComponent,
    ViewStateComponent,
    VersusLinkComponent,
    VersusPanelComponent,
  ],
  templateUrl: './place-page.component.html',
  styleUrl: './place-page.component.scss',
})
export class PlacePageComponent {
  /** Route parameter (router input binding): the place's id, current or former (ADR-0023). */
  readonly id = input.required<string>();
  /** Query parameter `twins` (router input binding): open "Places that started alike" at once and scroll to it (ADR-0066). */
  readonly twins = input<string>();
  /** Query parameter `tab` (router input binding): the tab shown; none or an unknown one shows the Overview. */
  readonly tab = input<string>();
  /** Query parameter `vs` (router input binding, UX wave 4): another place shown side by side with this one. */
  readonly vs = input<string>();

  protected readonly catalog = inject(CatalogStore);
  protected readonly geography = inject(GeographyStore);
  private readonly placeNames = inject(PlaceNames);
  private readonly placeStore = inject(PlaceStore);
  private readonly dataSource = inject(LocatrixDataSource);
  private readonly router = inject(Router);
  private readonly title = inject(Title);
  protected readonly appName = inject(APP_CONFIG).appName;
  private readonly content = inject(ContentStore);
  private readonly document = inject(DOCUMENT);
  /** The last navigation that ended: the address and the tab's title were written anew (a tab, a fragment, a place). */
  private readonly navigated = toSignal(
    this.router.events.pipe(filter((event) => event instanceof NavigationEnd)),
  );
  /** For the printed page's last lines (shown in print only): the day it is printed and the page's address. */
  protected readonly printedOn = formatDate(new Date().toISOString());
  protected readonly pageLink = computed(() => {
    this.navigated();
    return this.document.location.href;
  });

  protected readonly standOutShare = formatPercent(STAND_OUT_SHARE / 100);
  protected readonly standOutPeers = formatNumber(STAND_OUT_MIN_PEERS);

  protected readonly currentId = computed(() => this.geography.currentId(this.id()));
  protected readonly entity = computed(() => this.geography.entity(this.currentId()));
  protected readonly geographyLoading = this.geography.resource.isLoading;
  protected readonly geographyError = this.geography.resource.error;
  /** The geography has loaded and has no place with this id, current or former. */
  protected readonly notFound = computed(
    () => this.geography.resource.hasValue() && !this.entity(),
  );

  private readonly file = rxResource({
    params: () => {
      const e = this.entity();
      return e ? { level: e.level, id: e.id } : undefined;
    },
    stream: ({ params }) => this.placeStore.place(params.level, params.id),
  });
  /** The place file; null when the catalog lists none for the level; undefined while loading or after an error. */
  protected readonly place = computed(() => valueOf(this.file));
  protected readonly fileLoading = this.file.isLoading;
  protected readonly fileError = this.file.error;

  protected readonly level = computed(() => this.entity()?.level);
  protected readonly levelName = computed(() => this.catalog.levelName(this.level()));
  protected readonly levelNoun = computed(() => lowerFirst(this.catalog.levelPlural(this.level())));
  protected readonly parent = computed(() => this.geography.entity(this.entity()?.parentId));
  /** The place and its parent, nearest first: where `lx-place-representation` looks for a constituency (wave 15, M). */
  protected readonly representationIds = computed(() =>
    [this.entity()?.id, this.parent()?.id].filter((id): id is string => !!id),
  );
  /** The places above this one, the country first, the parent last (the breadcrumbs). */
  protected readonly placeLink = placeLink;
  protected readonly trail = computed<Crumb[]>(() => {
    const chain: Crumb[] = [];
    const seen = new Set<string>();
    for (
      let a = this.geography.entity(this.entity()?.parentId);
      a && !seen.has(a.id);
      a = this.geography.entity(a.parentId)
    ) {
      seen.add(a.id);
      chain.unshift({ id: a.id, name: a.name });
    }
    return chain;
  });
  protected readonly parentLevel = computed(() =>
    lowerFirst(this.catalog.levelName(this.parent()?.level)),
  );
  /** The country page compares with nothing and ranks among nothing: it is the reference. */
  protected readonly isCountry = computed(
    () => !!this.entity() && this.entity()?.id === this.geography.country()?.id,
  );
  private readonly countryName = computed(() => this.geography.country()?.name ?? '');
  /** The place's level when the maps draw it (a level with boundaries), else null. */
  private readonly mapLevel = computed(() => {
    const level = this.level();
    return level && this.catalog.boundaryLevels().includes(level) ? level : null;
  });

  /**
   * The place's ancestors whose files hold values the page's level does not have (the county on a municipality's
   * page), nearest first. The country is left out: it is the reference values are compared with, on its own page.
   */
  private readonly ancestorPlaces = computed<AncestorPlace[]>(() => {
    const e = this.entity();
    const country = this.geography.country()?.id;
    if (!e) {
      return [];
    }
    const chain: GeoEntity[] = [];
    for (
      let a = this.geography.entity(e.parentId);
      a && a.id !== country && !chain.includes(a);
      a = this.geography.entity(a.parentId)
    ) {
      chain.push(a);
    }
    return ancestorsToLoad(e.level, chain, this.catalog.datasets()).map((a) => ({
      id: a.id,
      name: a.name,
      level: a.level,
    }));
  });
  private readonly ancestorFiles = rxResource({
    params: () => {
      const places = this.ancestorPlaces();
      return places.length > 0 ? { places } : undefined;
    },
    stream: ({ params }) =>
      forkJoin(
        params.places.map((place) =>
          this.placeStore.place(place.level, place.id).pipe(
            map((file) => ({ place, file, failed: false })),
            // The page still shows the place's own values; it says which ancestor's could not be loaded.
            catchError(() => of({ place, file: null, failed: true })),
          ),
        ),
      ),
  });
  /** Ancestors whose file failed to load: their values are missing from the page, and the page says so. */
  protected readonly ancestorErrors = computed(() =>
    (valueOf(this.ancestorFiles) ?? []).filter((a) => a.failed).map((a) => a.place),
  );

  /** The values by top-level category (ADR-0047): the place's own, then its ancestors' where its level has none. */
  private readonly sectionData = computed(() => {
    const file = this.place();
    const level = this.level();
    if (!file || !level) {
      return [];
    }
    return placeSections({
      file,
      level,
      ancestors: (valueOf(this.ancestorFiles) ?? []).flatMap((a) =>
        a.file ? [{ place: a.place, file: a.file }] : [],
      ),
      datasets: this.catalog.datasets(),
      categories: this.catalog.catalog()?.categories ?? [],
    });
  });
  /** The place's own table rows, in page order: headline values, stand-outs and Explore's link read them. */
  private readonly rows = computed(() =>
    sectionDatasets(this.sectionData())
      .filter((d) => !d.from)
      .flatMap((d) => d.rows),
  );

  private readonly viewContext: PlaceViewContext = {
    catalog: this.catalog,
    entity: this.entity,
    level: this.level,
    levelNoun: this.levelNoun,
    place: this.place,
    isCountry: this.isCountry,
    countryName: this.countryName,
  };

  /** Each section with its datasets' rows and bars, worked out once per file. */
  protected readonly sections = computed<SectionView[]>(() =>
    this.sectionData().map((s) => {
      const all = [...s.datasets, ...s.children.flatMap((c) => c.datasets)];
      return {
        id: s.id,
        name: this.catalog.categoryName(s.id),
        notes: s.notes,
        sources: this.catalog.sources([...new Set(all.flatMap((d) => d.dataset.sourceIds))]),
        datasets: s.datasets.map((d) => datasetView(this.viewContext, d)),
        children: s.children.map((c) => ({
          id: c.id,
          name: this.catalog.categoryName(c.id),
          datasets: c.datasets.map((d) => datasetView(this.viewContext, d)),
        })),
      };
    }),
  );
  private readonly sectionDatasetViews = computed(() =>
    this.sections().flatMap((s) => [...s.datasets, ...s.children.flatMap((c) => c.datasets)]),
  );

  /** What a downloaded image of each category card says under it, by category id. */
  protected readonly cardFooters = computed(() =>
    placeCardFooters(this.sections(), this.entity()?.name ?? '', this.appName, (ids) =>
      this.catalog.sources(ids),
    ),
  );
  private readonly views = computed(() =>
    this.sectionDatasetViews()
      .filter((d) => !d.from)
      .flatMap((d) => d.rows),
  );

  protected readonly headlines = computed<OverviewHeadline[]>(() => {
    const views = new Map(this.views().map((v) => [v.row, v] as const));
    // Sensitive and categorical values are never headline values (ADR-0048).
    const ranked = this.rows().filter((r) => isRanked(r.indicator));
    return placeHeadlines(ranked, this.catalog.featured()?.kpis ?? []).map((h) => {
      const view = views.get(h.row)!;
      return {
        label: h.label,
        icon: categoryIcon(h.row.dataset.category),
        value: view.value,
        flag: view.flag,
        view,
        caption: [view.period, view.rank].filter((t): t is string => !!t).join(' · '),
      };
    });
  });

  /** The population band the place is ranked in among places of a similar size ("Similar size, population 1,512–2,480 (2026)"). */
  protected readonly populationBand = computed(() => {
    const band = this.place()?.peers.band;
    if (!band || this.isCountry()) {
      return null;
    }
    const from = formatNumber(band.from);
    const to = formatNumber(band.to);
    const period = formatPeriod(band.period);
    return $localize`:Under a place's title, the population band of similar-size places it is ranked in, FROM to TO inhabitants and the year of the populations@@placeMotion.hero.band:Similar size, population ${from}:from:–${to}:to: (${period}:period:)`;
  });

  protected readonly standOuts = computed<StandOutView[]>(() =>
    this.isCountry() ? [] : standOutViews(this.rows(), this.views(), this.levelNoun()),
  );

  /** The sources of the stand-out values, each once. */
  protected readonly standOutSources = computed(() =>
    this.catalog.sources([
      ...new Set(this.standOuts().flatMap((s) => s.view.row.dataset.sourceIds)),
    ]),
  );

  protected readonly neighbours = computed<ChildPlace[]>(() =>
    (this.place()?.neighbours ?? [])
      .map((id) => ({ id, name: this.placeNames.name(id) }))
      .sort((a, b) => this.content.byName()(a.name, b.name)),
  );

  /** The places inside this one, one table per level, coarse first. */
  protected readonly children = computed<ChildGroup[]>(() => {
    const e = this.entity();
    return e
      ? childGroups(
          e,
          (this.catalog.country()?.levels ?? []).map((l) => l.id),
          this.geography.children(e.id),
          (level) => this.catalog.levelPlural(level),
        )
      : [];
  });

  /** Datasets published at the level with no value for the place; linked when the catalog lists them. */
  protected readonly missing = computed(() =>
    (this.place()?.missing ?? []).map((id) => {
      const dataset = this.catalog.dataset(id);
      return { id, title: dataset?.title ?? id, listed: !!dataset };
    }),
  );

  /** What `?vs=` names (UX wave 4): the side-by-side tab is there while it is set. */
  protected readonly versus = pageVersus({ vs: this.vs, tab: this.tab, entity: this.entity });
  /** The page's tabs (2026-12-09): Overview, Side by side, Stands out, each category, Around, Data and sources. */
  protected readonly tabs = computed(() =>
    placeTabs({
      hasPlace: !!this.place(),
      isCountry: this.isCountry(),
      sections: this.sections(),
      versus: versusTabName(this.versus()),
    }),
  );
  /**
   * The tab shown: the address's `tab` (a sub-category's opens its parent's), "Around" when the link asks for the
   * places that started alike (`twins`), else the Overview.
   */
  protected readonly active = computed(() => {
    const tabs = this.tabs();
    const asked = this.tab();
    if (this.twins() !== undefined && !asked) {
      return activeTab(tabs, AROUND_TAB);
    }
    const parent = this.catalog.catalog()?.categories?.find((c) => c.id === asked)?.parent;
    return activeTab(tabs, tabs.some((t) => t.id === asked) ? asked : parent);
  });
  protected readonly built = builtTabs(this.active);
  /** -1 when the tab shown is left of the one before, 1 when right: the side the new panel slides in from. */
  protected readonly direction = signal(0);
  protected readonly tabsLabel = $localize`:Accessible name of the tabs of a place's page@@placeTabs.nav.label:Parts of this place’s page`;
  protected readonly overviewTab = OVERVIEW_TAB;
  protected readonly standOutTab = STAND_OUT_TAB;
  protected readonly aroundTab = AROUND_TAB;
  protected readonly dataTab = DATA_TAB;
  protected readonly versusTab = VERSUS_TAB;
  protected readonly tabQuery = tabQuery;
  private readonly tabPanels = viewChild<ElementRef<HTMLElement>>('tabPanels');

  /** The Overview's cards: each category's key values (picked, never computed). */
  protected readonly highlights = computed(() =>
    categoryHighlights(this.sections(), new Date().getFullYear()),
  );
  protected readonly profile = computed(() => rankProfile(this.highlights()));
  /** A category tab's key values with a position among peers, drawn at its top like the Overview's chart. */
  protected readonly categoryKeyRows = computed(() => categoryKeyRows(this.highlights()));
  /** The stand-outs as the chart draws them: the best (or highest) first, then the worst (or lowest). */
  protected readonly standOutRows = computed(() =>
    standOutRows(this.standOuts(), (id) => this.catalog.categoryName(id)),
  );
  /** The places inside this one, counted per level in words: "55 municipalities". */
  protected readonly childrenText = computed(() =>
    listInWords(this.children().map((g) => this.catalog.levelCount(g.level, g.places.length))),
  );
  protected readonly peerCount = computed(() =>
    this.isCountry() ? null : (this.place()?.peers.count ?? null),
  );
  protected readonly hasMap = computed(() => this.mapLevel() !== null);
  protected readonly parentCrumb = computed(() => {
    const p = this.parent();
    return p && !this.isCountry() ? { id: p.id, name: p.name } : null;
  });

  protected readonly highlightOf = computed(
    () => new Map(this.highlights().map((h) => [h.id, h] as const)),
  );
  protected readonly iconOf = categoryIcon;
  protected readonly jumpLabel = $localize`:Accessible name of the links to each dataset at the top of a category's tab on a place's page@@placeTabs.category.jump:Datasets in this category`;

  protected readonly countText = categoryCountText;
  protected readonly datasetsOf = sectionDatasetLinks;

  protected readonly crumbsLabel = $localize`:Accessible name of the trail of places above a place@@placeUx.breadcrumbs.label:Where this place lies`;

  /** Each source of the datasets on the page once, an ancestor's values' included. */
  protected readonly sources = computed(() =>
    this.catalog.sources([
      ...new Set(this.sectionDatasetViews().flatMap((d) => d.dataset.sourceIds)),
    ]),
  );

  /** Set once the Data tab was opened or the page is printed (`checks.json` loads then); never unset. */
  private readonly checksWanted = signal(false);
  private readonly watchChecks = effect(() => {
    if (this.active() === DATA_TAB) {
      this.checksWanted.set(true);
    }
  });
  private readonly checksFile = rxResource({
    params: () => (this.checksWanted() ? true : undefined),
    stream: () => this.dataSource.checks().pipe(catchError(() => of(null))),
  });
  /**
   * The two-source checks (ADR-0042) that list this place: each side's dataset, value and period, the tests that list
   * it and the published text on why the sources differ. Hidden when none lists it or `checks.json` is missing.
   */
  protected readonly checks = computed<CheckView[]>(() => {
    const artifact = valueOf(this.checksFile);
    const e = this.entity();
    if (!artifact || !e) {
      return [];
    }
    const localised = localiseChecks(artifact, appLanguage());
    return placeChecks(localised, this.geography.countryCode, e).map((c) => ({
      id: c.finding.id,
      title: c.finding.title,
      description: c.finding.description,
      a: checkSide(this.catalog, c.finding.a, c.a),
      b: checkSide(this.catalog, c.finding.b, c.b),
      found: c.tests.map(checkFound),
    }));
  });

  /** God's Eye with the place selected, when the map draws its level. */
  protected readonly mapQuery = computed(() => {
    const e = this.entity();
    return e && this.mapLevel() ? { place: e.id } : {};
  });

  /**
   * Explore with the place selected on an indicator it has: a headline one, else the first on the page, else the
   * first dataset published at its level. No place when the map does not draw its level.
   */
  protected readonly exploreQuery = computed(() => {
    const e = this.entity();
    const level = this.mapLevel();
    const query: Record<string, string> = {};
    if (!e || !level) {
      return query;
    }
    const ranked = this.rows().filter((r) => isRanked(r.indicator));
    const fromFile =
      placeHeadlines(ranked, this.catalog.featured()?.kpis ?? [])[0]?.row ?? this.rows()[0];
    const dataset =
      fromFile?.dataset ?? this.catalog.datasets().find((d) => d.geoLevels.includes(level));
    const indicator = fromFile?.indicator ?? dataset?.indicators[0];
    if (dataset && indicator) {
      query['dataset'] = dataset.id;
      query['indicator'] = indicator.id;
    }
    query['level'] = level;
    query['place'] = e.id;
    return query;
  });

  constructor() {
    // The search palette's "On this page" (ADR-0079).
    inject(PageTabsService).provide(
      computed(() =>
        this.tabs().map((t) => ({
          id: t.id,
          label: t.label,
          link: {
            commands: ['/places', this.currentId()],
            queryParams: { tab: tabQuery(t.id), vs: this.vs() ?? null },
          },
        })),
      ),
    );
    // A page printed before its Data tab was opened still prints "Two sources".
    watchPrint(() => this.checksWanted.set(true));
    const fragment = openTabOfFragment(
      this.tab,
      computed(() => !!this.place()),
    );
    followTabChanges({
      active: this.active,
      tabs: this.tabs,
      panels: this.tabPanels,
      fragment,
      direction: this.direction,
    });
    // A former id (ADR-0023) opens the current place; the address then names the current id.
    effect(() => {
      const id = this.id();
      const current = this.currentId();
      if (this.entity() && current !== id) {
        void this.router.navigate(['/places', current], {
          replaceUrl: true,
          queryParamsHandling: 'preserve',
        });
      }
    });
    // The router puts the route's own title back at the end of every navigation, a tab's or a fragment's too.
    effect(() => {
      this.navigated();
      const id = this.entity()?.id;
      if (id) {
        this.title.setTitle(placeDocumentTitle(this.placeNames.name(id), this.appName));
      }
    });
  }

  protected exportCsv(): void {
    exportPlaceCsv(this.place(), this.catalog, this.appName);
  }
}
