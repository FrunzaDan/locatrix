import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { DOCUMENT } from '@angular/common';
import { rxResource } from '@angular/core/rxjs-interop';
import { catchError, forkJoin, map, of } from 'rxjs';
import { Title } from '@angular/platform-browser';
import { Router, RouterLink } from '@angular/router';
import { MatButton } from '@angular/material/button';
import { APP_CONFIG } from '../../core/config/app-config.constants';
import { ContentStore } from '../../core/stores/content-store.service';
import { placeLink } from '../../shared/url/app-links';
import { GeoEntity, GeoLevel } from '../../interfaces/geography';
import { CatalogStore } from '../../core/stores/catalog-store.service';
import { LocatrixDataSource } from '../../core/data/data-source.service';
import { GeographyStore } from '../../core/stores/geography-store.service';
import { PlaceStore } from '../../core/stores/place-store.service';
import { verdictClass, verdictIcon } from '../../shared/colour/color-scale';
import { formatDate, formatNumber, formatPercent, formatPeriod } from '../../core/i18n/format';
import { placeHeadlines, STAND_OUT_MIN_PEERS, STAND_OUT_SHARE, standOuts } from './place-file';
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
import { wantsPrint } from './print';
import { localiseChecks } from '../../shared/analytics/two-source-checks';
import { valueOf } from '../../core/stores/resource-value';
import { whenVisible } from './when-visible';
import { percentileWords } from '../../shared/analytics/distribution';
import { lowerFirst } from '../../core/i18n/text';
import { CopyLinkComponent } from '../../shared/ui/copy-link/copy-link.component';
import { DataDisclaimerComponent } from '../../shared/ui/data-disclaimer/data-disclaimer.component';
import { IconComponent } from '../../shared/ui/icon/icon.component';
import { KpiCardComponent } from '../../shared/ui/kpi-card/kpi-card.component';
import { PageHeaderComponent } from '../../shared/ui/page-header/page-header.component';
import { SourceAttributionComponent } from '../../shared/ui/source-attribution/source-attribution.component';
import { SourceChipComponent } from '../../shared/ui/source-chip/source-chip.component';
import { ValueFlagComponent } from '../../shared/ui/value-flag/value-flag.component';
import { ViewStateComponent } from '../../shared/ui/view-state/view-state.component';
import { PlaceRepresentationComponent } from './representation/place-representation.component';
import { PlaceTwinsComponent } from './twins/place-twins.component';
import { PlaceNearbyComponent } from '../../shared/map/nearby-points/place-nearby.component';
import { ChildPlace, PlaceChildrenTableComponent } from './place-children-table.component';
import { Crumb, PlaceBreadcrumbsComponent } from './place-breadcrumbs.component';
import { PlaceSectionNavComponent } from './place-section-nav.component';
import { placeNavItems } from './place-nav-items';
import { exportPlaceCsv } from './place-csv-export';
import { checkFound, checkSide } from './place-checks-view';
import { datasetView, PlaceViewContext } from './place-row-view';
import { CheckView, ChildGroup, SectionView, StandOutView } from './place-page.views';
import { RevealOnScrollDirective } from './reveal-on-scroll.directive';
import { PlaceDatasetComponent } from './place-dataset.component';
import { ImageExportComponent } from '../../shared/export/image-export/image-export.component';
import { dataDisclaimer } from '../../core/data/download-credits';
import { ImageFooter } from '../../shared/export/image-credits';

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
    ImageExportComponent,
    RouterLink,
    MatButton,
    CopyLinkComponent,
    DataDisclaimerComponent,
    IconComponent,
    KpiCardComponent,
    PageHeaderComponent,
    PlaceBreadcrumbsComponent,
    PlaceChildrenTableComponent,
    PlaceDatasetComponent,
    PlaceNearbyComponent,
    PlaceRepresentationComponent,
    PlaceTwinsComponent,
    PlaceSectionNavComponent,
    RevealOnScrollDirective,
    SourceAttributionComponent,
    SourceChipComponent,
    ValueFlagComponent,
    ViewStateComponent,
  ],
  templateUrl: './place-page.component.html',
  styleUrl: './place-page.component.scss',
})
export class PlacePageComponent {
  /** Route parameter (router input binding): the place's id, current or former (ADR-0023). */
  readonly id = input.required<string>();
  /** Query parameter `twins` (router input binding): open "Places that started alike" at once and scroll to it (ADR-0066). */
  readonly twins = input<string>();

  protected readonly catalog = inject(CatalogStore);
  protected readonly geography = inject(GeographyStore);
  private readonly placeStore = inject(PlaceStore);
  private readonly dataSource = inject(LocatrixDataSource);
  private readonly router = inject(Router);
  private readonly title = inject(Title);
  private readonly config = inject(APP_CONFIG);
  protected readonly appName = this.config.appName;
  private readonly content = inject(ContentStore);
  /** For the printed page's last lines (shown in print only): the day it is printed and the page's address. */
  protected readonly printedOn = formatDate(new Date().toISOString());
  protected readonly pageLink = inject(DOCUMENT).location.href;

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
  /** The level's plural in a sentence ("municipalities"). */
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

  /** What a downloaded image of each category card says under it (wave 11, agent E; owner, question 6), by category id. */
  protected readonly cardFooters = computed(() => {
    const place = this.entity()?.name ?? '';
    const app = this.appName;
    const disclaimer = dataDisclaimer(app);
    return new Map(
      this.sections().map((c): [string, ImageFooter] => {
        const datasets = [...c.datasets, ...c.children.flatMap((child) => child.datasets)];
        const notes = datasets.flatMap((d) =>
          d.rows.flatMap((r) => {
            const name = r.row.indicator.name;
            const formula = r.row.indicator.formula;
            return r.computed === 'formula'
              ? [
                  $localize`:Note in the footer of a downloaded category card about an indicator the app computes with a formula; INDICATOR then its FORMULA@@exports.image.cardFormula:${name}:indicator:: computed by ${app}:app: as ${formula}:formula:`,
                ]
              : r.computed === 'sum'
                ? [
                    $localize`:Note in the footer of a downloaded category card about an indicator the app adds up from smaller areas@@exports.image.cardSum:${name}:indicator:: computed by ${app}:app: from smaller areas`,
                  ]
                : [];
          }),
        );
        const sourceIds = [...new Set(datasets.flatMap((d) => d.dataset.sourceIds))];
        const categoryName = c.name;
        return [
          c.id,
          {
            title: $localize`:Title in the footer of a downloaded category card; CATEGORY such as Demography, then the PLACE@@exports.image.cardTitle:${categoryName}:category:: ${place}:place:`,
            computed: notes.length > 0,
            notes,
            attributions: [
              ...new Set(
                this.catalog
                  .sources(sourceIds)
                  .map((s) => s.attribution)
                  .filter((a) => !!a),
              ),
            ],
            disclaimer,
          },
        ];
      }),
    );
  });
  private readonly views = computed(() =>
    this.sectionDatasetViews()
      .filter((d) => !d.from)
      .flatMap((d) => d.rows),
  );

  protected readonly headlines = computed(() => {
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
        datasetId: h.row.dataset.id,
        indicatorId: h.row.indicator.id,
        sources: this.catalog.sources(h.row.dataset.sourceIds),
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

  protected readonly standOuts = computed<StandOutView[]>(() => {
    if (this.isCountry()) {
      return [];
    }
    const views = new Map(this.views().map((v) => [v.row, v] as const));
    // Sensitive and categorical values never stand out (ADR-0048).
    return standOuts(this.rows().filter((r) => isRanked(r.indicator))).map((s) => {
      const direction = s.row.indicator.direction;
      const verdict = s.side === 'top' ? 'better' : 'worse';
      const sense = direction ? 'better' : 'above';
      return {
        view: views.get(s.row)!,
        text:
          percentileWords(
            { rank: s.latest.rank ?? s.latest.of, of: s.latest.of, percentile: s.percentile },
            direction,
            this.levelNoun(),
          ) ?? '',
        icon: verdictIcon(verdict, sense),
        tone: verdictClass(verdict, sense),
      };
    });
  });

  /** The sources of the stand-out values, each once. */
  protected readonly standOutSources = computed(() =>
    this.catalog.sources([
      ...new Set(this.standOuts().flatMap((s) => s.view.row.dataset.sourceIds)),
    ]),
  );

  protected readonly neighbours = computed<ChildPlace[]>(() =>
    (this.place()?.neighbours ?? [])
      .map((id) => ({ id, name: this.geography.name(id) }))
      .sort((a, b) => this.content.byName()(a.name, b.name)),
  );

  /** The places inside this one, one table per level, coarse first. */
  protected readonly children = computed<ChildGroup[]>(() => {
    const e = this.entity();
    if (!e) {
      return [];
    }
    const levels = (this.catalog.country()?.levels ?? []).map((l) => l.id);
    const byLevel = new Map<GeoLevel, ChildPlace[]>();
    for (const child of this.geography.children(e.id)) {
      byLevel.set(child.level, [
        ...(byLevel.get(child.level) ?? []),
        { id: child.id, name: child.name },
      ]);
    }
    return [...byLevel]
      .sort(([a], [b]) => levels.indexOf(a) - levels.indexOf(b))
      .map(([level, places]) => {
        const plural = this.catalog.levelPlural(level);
        const name = e.name;
        return {
          level,
          caption: $localize`:Caption of the table of the places of one level inside a place, e.g. Municipalities in Cluj@@placePage.page.childrenCaption:${plural}:places: in ${name}:place:`,
          noun: lowerFirst(plural),
          places,
        };
      });
  });

  /** Datasets published at the level with no value for the place; linked when the catalog lists them. */
  protected readonly missing = computed(() =>
    (this.place()?.missing ?? []).map((id) => {
      const dataset = this.catalog.dataset(id);
      return { id, title: dataset?.title ?? id, listed: !!dataset };
    }),
  );

  protected readonly navItems = computed(() =>
    placeNavItems({
      hasPlace: !!this.place(),
      isCountry: this.isCountry(),
      sections: this.sections(),
      hasChecks: this.checks().length > 0,
      hasChildren: this.children().length > 0,
    }),
  );
  protected readonly navLabel = $localize`:Accessible name of the table of contents of a place's page@@placeUx.nav.label:On this page`;
  protected readonly crumbsLabel = $localize`:Accessible name of the trail of places above a place@@placeUx.breadcrumbs.label:Where this place lies`;

  /** Each source of the datasets on the page once, an ancestor's values' included. */
  protected readonly sources = computed(() =>
    this.catalog.sources([
      ...new Set(this.sectionDatasetViews().flatMap((d) => d.dataset.sourceIds)),
    ]),
  );

  /** Marks where the "Two sources" section goes; `checks.json` loads when it nears the viewport (owner Q5, wave 16). */
  private readonly checksAnchor = viewChild<ElementRef<HTMLElement>>('checksAnchor');
  /** Set once the anchor came into view (at once without IntersectionObserver); never unset. */
  private readonly checksWanted = signal(false);
  private readonly watchChecks = effect((onCleanup) => {
    const anchor = this.checksAnchor()?.nativeElement;
    if (anchor && !this.checksWanted()) {
      onCleanup(whenVisible(anchor, () => this.checksWanted.set(true)));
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

  /** The published place file, as it is (it carries its own credits, ADR-0025 amendment). */
  protected readonly jsonUrl = computed(() => {
    const folder = this.catalog.country()?.places?.path;
    const file = this.place();
    return folder && file
      ? this.dataSource.artifactUrl(`${folder}/${file.level}/${encodeURIComponent(file.id)}.json`)
      : null;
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
    // A page printed before "Two sources" was scrolled to still prints it. A browser prints the page as it is when
    // `beforeprint` returns, so the file is asked for as early as printing can be seen coming: Ctrl/Cmd+P, the print
    // media query (also what a print preview and `emulateMedia` raise) and `beforeprint` itself.
    const win = inject(DOCUMENT).defaultView;
    if (win) {
      const wantChecks = () => this.checksWanted.set(true);
      const onKey = (e: KeyboardEvent) => {
        if (wantsPrint(e)) {
          wantChecks();
        }
      };
      const media = win.matchMedia?.('print');
      win.addEventListener('beforeprint', wantChecks);
      win.addEventListener('keydown', onKey);
      media?.addEventListener?.('change', wantChecks);
      if (media?.matches) {
        wantChecks();
      }
      inject(DestroyRef).onDestroy(() => {
        win.removeEventListener('beforeprint', wantChecks);
        win.removeEventListener('keydown', onKey);
        media?.removeEventListener?.('change', wantChecks);
      });
    }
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
    effect(() => {
      this.id();
      const name = this.entity()?.name;
      if (name) {
        const app = this.appName;
        this.title.setTitle(
          $localize`:Browser tab title of a place's page, e.g. Cluj · Locatrix@@placePage.page.documentTitle:${name}:place: · ${app}:app:`,
        );
      }
    });
  }

  protected exportCsv(): void {
    exportPlaceCsv(this.place(), this.catalog, this.appName);
  }
}
