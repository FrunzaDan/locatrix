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
import { APP_CONFIG } from '../../constants/app-config.constants';
import { nameCompare } from '../../utils/collation';
import { IconName } from '../../constants/icons.constants';
import { SourceInfo } from '../../interfaces/catalog';
import {
  compareLink,
  datasetLink,
  exploreLink,
  godsEyeLink,
  placeLink,
} from '../../utils/app-links';
import { CheckTests } from '../../interfaces/checks';
import { GeoEntity, GeoLevel } from '../../interfaces/geography';
import { CatalogStore } from '../../services/catalog-store.service';
import { LocatrixDataSource } from '../../services/data-source.service';
import { GeographyStore } from '../../services/geography-store.service';
import { PlaceStore } from '../../services/place-store.service';
import {
  citedNationalText,
  comparisonText,
  comparisonWithValue,
  indicatorReference,
  referenceVerdictClass,
  verdictClass,
  verdictIcon,
  verdictOf,
} from '../../utils/color-scale';
import { creditLines, credits, datasetCredit } from '../../utils/download-credits';
import { downloadCsv, slug } from '../../utils/export';
import { valueFlag } from '../../utils/flags';
import {
  formatDate,
  formatNumber,
  formatPercent,
  formatPeriod,
  formatRank,
  formatValue,
} from '../../utils/format';
import {
  PLACE_CSV_HEADER,
  placeCategories,
  placeCsvRows,
  placeHeadlines,
  PlaceIndicatorRow,
  STAND_OUT_MIN_PEERS,
  STAND_OUT_SHARE,
  standOuts,
} from '../../utils/place-file';
import {
  AncestorPlace,
  ancestorsToLoad,
  placeChecks,
  placeSections,
  sectionDatasets,
  SectionDataset,
} from '../../utils/place-sections';
import { meterFill } from '../../utils/place-motion';
import { categoryIcon } from '../../utils/data-icons';
import { categoryLabel, isCategorical, isRanked } from '../../utils/indicator-traits';
import { appLanguage } from '../../utils/locale';
import { wantsPrint } from '../../utils/print';
import { localiseChecks, sideIndicators } from '../../utils/two-source-checks';
import { valueOf } from '../../utils/resource-value';
import { whenVisible } from '../../utils/when-visible';
import { bandRankWords, percentileWords } from '../../utils/distribution';
import { rankOrder } from '../../utils/insights';
import { lowerFirst } from '../../utils/text';
import { CopyLinkComponent } from '../copy-link/copy-link.component';
import { DataDisclaimerComponent } from '../data-disclaimer/data-disclaimer.component';
import { IconComponent } from '../icon/icon.component';
import { KpiCardComponent } from '../kpi-card/kpi-card.component';
import { PageHeaderComponent } from '../page-header/page-header.component';
import { SourceAttributionComponent } from '../source-attribution/source-attribution.component';
import { SourceChipComponent } from '../source-chip/source-chip.component';
import { ValueFlagComponent } from '../value-flag/value-flag.component';
import { ViewStateComponent } from '../view-state/view-state.component';
import { PlaceRepresentationComponent } from '../place-representation/place-representation.component';
import { PlaceNearbyComponent } from '../nearby-points/place-nearby.component';
import { ChildPlace, PlaceChildrenTableComponent } from './place-children-table.component';
import { Crumb, PlaceBreadcrumbsComponent } from './place-breadcrumbs.component';
import { PlaceSectionNavComponent, SectionNavItem } from './place-section-nav.component';
import { RevealOnScrollDirective } from './reveal-on-scroll.directive';
import { Comparison, DatasetView, PlaceDatasetComponent, RowView } from './place-dataset.component';
import { ImageExportComponent } from '../image-export/image-export.component';
import { dataDisclaimer } from '../../utils/download-credits';
import { ImageFooter } from '../../utils/image-credits';

/** A section of values (ADR-0047 top-level category) as the page shows it. */
interface SectionView {
  readonly id: string;
  readonly name: string;
  readonly notes: readonly string[];
  /** The sources of every value in the section, each once. */
  readonly sources: readonly SourceInfo[];
  readonly datasets: readonly DatasetView[];
  readonly children: readonly {
    readonly id: string;
    readonly name: string;
    readonly datasets: readonly DatasetView[];
  }[];
}

/** One side of a two-source check on the place page. */
interface CheckSideView {
  readonly dataset: string;
  readonly datasetId: string;
  readonly indicators: string;
  readonly value: string;
  readonly period: string;
  readonly sources: readonly SourceInfo[];
}

/** A two-source check that lists the place (ADR-0042). */
interface CheckView {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly a: CheckSideView;
  readonly b: CheckSideView;
  readonly found: readonly string[];
}

interface StandOutView {
  readonly view: RowView;
  readonly text: string;
  readonly icon: IconName | null;
  readonly tone: string;
}

interface ChildGroup {
  readonly level: GeoLevel;
  readonly caption: string;
  readonly noun: string;
  readonly places: readonly ChildPlace[];
}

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

  protected readonly catalog = inject(CatalogStore);
  protected readonly geography = inject(GeographyStore);
  private readonly placeStore = inject(PlaceStore);
  private readonly dataSource = inject(LocatrixDataSource);
  private readonly router = inject(Router);
  private readonly title = inject(Title);
  private readonly config = inject(APP_CONFIG);
  protected readonly appName = this.config.appName;
  private readonly byName = nameCompare(this.config.countryContent.collation);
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

  /** Each section with its datasets' rows and bars, worked out once per file. */
  protected readonly sections = computed<SectionView[]>(() =>
    this.sectionData().map((s) => {
      const all = [...s.datasets, ...s.children.flatMap((c) => c.datasets)];
      return {
        id: s.id,
        name: this.catalog.categoryName(s.id),
        notes: s.notes,
        sources: this.catalog.sources([...new Set(all.flatMap((d) => d.dataset.sourceIds))]),
        datasets: s.datasets.map((d) => this.datasetView(d)),
        children: s.children.map((c) => ({
          id: c.id,
          name: this.catalog.categoryName(c.id),
          datasets: c.datasets.map((d) => this.datasetView(d)),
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
      .sort((a, b) => this.byName(a.name, b.name)),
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

  /** The page's table of contents: the headings that are on the page now, in page order. */
  protected readonly navItems = computed<SectionNavItem[]>(() => {
    if (!this.place()) {
      return [];
    }
    const items: SectionNavItem[] = [
      {
        id: 'place-headlines',
        icon: 'leaderboard',
        label: $localize`:Table of contents of a place's page, the headline values@@placeUx.nav.headlines:Headlines`,
      },
    ];
    if (!this.isCountry()) {
      items.push({
        id: 'place-stand-out',
        icon: 'military_tech',
        label: $localize`:Table of contents of a place's page, where the place stands out@@placeUx.nav.standOut:Stands out`,
      });
    }
    for (const c of this.sections()) {
      items.push({ id: `place-category-${c.id}`, icon: categoryIcon(c.id), label: c.name });
    }
    if (this.checks().length > 0) {
      items.push({
        id: 'place-two-sources',
        icon: 'compare_arrows',
        label: $localize`:Table of contents of a place's page, the two-source checks@@placeUx.nav.twoSources:Two sources`,
      });
    }
    items.push({
      id: 'place-neighbours',
      icon: 'pin_drop',
      label: $localize`:Table of contents of a place's page, the neighbouring places@@placeUx.nav.neighbours:Neighbours`,
    });
    if (this.children().length > 0) {
      items.push({
        id: 'place-children',
        icon: 'apartment',
        label: $localize`:Table of contents of a place's page, the places inside it@@placeUx.nav.inside:Places inside`,
      });
    }
    items.push(
      {
        id: 'place-gaps',
        icon: 'inbox',
        label: $localize`:Table of contents of a place's page, the datasets without a value@@placeUx.nav.gaps:Data gaps`,
      },
      {
        id: 'place-sources',
        icon: 'link',
        label: $localize`:Table of contents of a place's page, sources and licences@@placeUx.nav.sources:Sources`,
      },
      {
        id: 'place-downloads',
        icon: 'download',
        label: $localize`:Table of contents of a place's page, the downloads@@placeUx.nav.downloads:Downloads`,
      },
    );
    return items;
  });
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
      a: this.checkSide(c.finding.a, c.a),
      b: this.checkSide(c.finding.b, c.b),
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
    const file = this.place();
    if (!file) {
      return;
    }
    // Every value of the place's own file, parts of a whole included; never an ancestor's.
    const order = (this.catalog.catalog()?.categories ?? []).map((c) => c.id);
    const groups = placeCategories(file, this.catalog.datasets(), order).flatMap((c) => c.datasets);
    const notes = creditLines(
      credits(
        groups.map((g) =>
          datasetCredit(g.dataset, this.catalog.sources(g.dataset.sourceIds), {
            appName: this.appName,
            indicatorIds: g.rows.map((r) => r.indicator.id),
            levels: [file.level],
            levelName: (l: GeoLevel) => this.catalog.levelName(l),
          }),
        ),
        this.appName,
      ),
    );
    downloadCsv(
      `${slug(file.name)}-${slug(file.id)}.csv`,
      PLACE_CSV_HEADER,
      placeCsvRows(
        file,
        groups.flatMap((g) => g.rows),
      ),
      notes,
    );
  }

  private datasetView(d: SectionDataset): DatasetView {
    return {
      dataset: d.dataset,
      from: d.from,
      sources: this.catalog.sources(d.dataset.sourceIds),
      rows: d.rows.map((r) => this.rowView(r, d.from)),
      compositions: d.compositions.map((c) => {
        const name = c.total?.name ?? d.dataset.title;
        const period = formatPeriod(c.period ?? undefined);
        return {
          key: c.totalId,
          caption: c.period
            ? $localize`:Caption of a full bar of the parts of a whole on a place's page; NAME is the total, e.g. Population by ethnicity (2021)@@placeSections.composition.caption:${name}:name: (${period}:period:)`
            : name,
          total: c.totalValue,
          parts: c.parts.map((p) => ({
            id: p.indicator.id,
            label: p.indicator.name,
            value: p.value,
          })),
        };
      }),
    };
  }

  /**
   * A row as the table shows it. An ancestor's value is labelled as its own (in the template) and never compared
   * or ranked as the place's; a sensitive or categorical value has no rank, percentile or comparison (ADR-0048), and
   * a categorical one shows its label.
   */
  private rowView(row: PlaceIndicatorRow, from: AncestorPlace | null = null): RowView {
    const latest = row.entry.latest;
    const { indicator, dataset } = row;
    const direction = indicator.direction;
    const flag = valueFlag(dataset, latest?.flag);
    const placeId = from?.id ?? this.entity()?.id;
    const placeLevel = from?.level ?? this.level();
    const level =
      placeLevel && this.catalog.boundaryLevels().includes(placeLevel) ? placeLevel : null;
    const name = indicator.name;
    const own = !from && isRanked(indicator);
    // The country is the reference: it ranks among nothing.
    const ranked =
      own &&
      !this.isCountry() &&
      latest?.rank !== undefined &&
      latest.rank !== null &&
      latest.of >= 2
        ? { rank: latest.rank, of: latest.of, percentile: latest.percentile ?? null }
        : null;
    const categorical = isCategorical(indicator);
    const ref = { datasetId: dataset.id, indicatorId: indicator.id };
    const parentId = this.entity()?.parentId;
    const exploreView =
      level && placeId ? { level, place: placeId, period: latest?.period ?? null } : null;
    const rank = ranked ? formatRank(ranked.rank, ranked.of, rankOrder(direction)) : null;
    return {
      row,
      latest,
      value: categorical
        ? (categoryLabel(indicator, latest?.value) ?? formatValue(latest?.value, '', 0))
        : formatValue(latest?.value, indicator.unit, indicator.decimals),
      flag,
      period: formatPeriod(latest?.period),
      comparison: !own || flag?.coverageGap ? null : this.comparison(row),
      rank,
      percentile: percentileWords(ranked, direction, this.levelNoun()),
      meter: meterFill(ranked?.percentile),
      bandRank:
        ranked && latest?.bandOf
          ? bandRankWords(
              latest,
              this.place()?.peers.band,
              direction,
              this.catalog.levelCount(this.level(), latest.bandOf),
            )
          : null,
      explore: exploreView ? (exploreLink(ref, exploreView).queryParams ?? null) : null,
      godsEye: exploreView ? godsEyeLink(ref, { period: latest?.period, place: placeId }) : null,
      compare: placeId
        ? compareLink(ref, [
            placeId,
            ...(!from && parentId && parentId !== placeId ? [parentId] : []),
          ])
        : null,
      mapLabel: $localize`:Accessible name of the link that maps an indicator in Explore, e.g. Show Population on the map@@placePage.page.mapIndicator:Show ${name}:indicator: on the map`,
      godsEyeLabel: $localize`:Accessible name of the link that opens an indicator on God's Eye with the place, e.g. Show Population in God's Eye@@placeUx.row.godsEye:Show ${name}:indicator: in God’s Eye`,
      compareLabel: $localize`:Accessible name of the link that compares an indicator for the place and its parent, e.g. Compare Population@@placeUx.row.compare:Compare ${name}:indicator:`,
      indicatorLink: datasetLink(dataset.id, indicator.id),
      computed: indicator.formula
        ? 'formula'
        : placeLevel && indicator.derivedLevels.includes(placeLevel)
          ? 'sum'
          : null,
      labels:
        categorical && row.series.length > 1
          ? row.series
              .map(
                (p) => `${formatPeriod(p.period)}: ${categoryLabel(indicator, p.value) ?? p.value}`,
              )
              .join(' · ')
          : null,
      from,
    };
  }

  private checkSide(
    side: { datasetId: string; indicatorId: string; period: string; plus?: readonly string[] },
    value: number | null,
  ): CheckSideView {
    const dataset = this.catalog.dataset(side.datasetId);
    const indicator = dataset?.indicators.find((i) => i.id === side.indicatorId);
    return {
      dataset: dataset?.title ?? side.datasetId,
      datasetId: side.datasetId,
      indicators: sideIndicators(side)
        .map((id) => dataset?.indicators.find((i) => i.id === id)?.name ?? id)
        .join(' + '),
      value: value === null ? '–' : formatValue(value, indicator?.unit ?? '', 0),
      period: formatPeriod(side.period),
      sources: this.catalog.sources(dataset?.sourceIds ?? []),
    };
  }

  /**
   * The latest value against its reference, as on the maps (`indicatorReference`): a rate against the country's
   * value, a total against the mean of the peers; better/worse with a direction (ADR-0015), else higher/lower. The
   * average is given with its value, since the page shows only the place's.
   */
  private comparison(row: PlaceIndicatorRow): Comparison | null {
    const latest = row.entry.latest;
    if (!latest || this.isCountry()) {
      return null;
    }
    const reference = indicatorReference(
      latest.average !== undefined && latest.average !== null ? [latest.average] : [],
      row.indicator,
      { value: latest.countryValue ?? undefined, label: this.countryName() },
      latest.period,
    );
    if (!reference) {
      return null;
    }
    const verdict = verdictOf(latest.value, reference.value, reference.direction);
    const format = (v: number) => formatValue(v, row.indicator.unit, row.indicator.decimals);
    if (reference.cited) {
      // A cited target (ADR-0057): its value and act, and the country's value kept in words.
      return {
        text: comparisonWithValue(verdict, reference, format),
        icon: verdictIcon(verdict, reference.sense),
        tone: referenceVerdictClass(verdict, reference),
        citation: { text: reference.cited.citation, url: reference.cited.url },
        national: citedNationalText(reference, format),
      };
    }
    const text = comparisonText(verdict, reference);
    return {
      text: reference.heading ? `${text} (${format(reference.value)})` : text,
      icon: verdictIcon(verdict, reference.sense),
      tone: verdictClass(verdict, reference.sense),
    };
  }
}

/** What a test that lists the place says about it, naming no side as wrong. */
function checkFound(test: CheckTests): string {
  switch (test) {
    case 'b-above-a':
      return $localize`:On a place's page, a two-source check found that the second source counts more here than the first@@placeSections.checks.bAboveA:Source B counts more here than source A.`;
    case 'a-only':
      return $localize`:On a place's page, a two-source check found that only the first source counts some here@@placeSections.checks.aOnly:Source A counts some here and source B none.`;
    case 'b-only':
      return $localize`:On a place's page, a two-source check found that only the second source counts some here@@placeSections.checks.bOnly:Source B counts some here and source A none.`;
  }
}
