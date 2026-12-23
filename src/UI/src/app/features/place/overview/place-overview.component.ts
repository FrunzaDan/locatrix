import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  linkedSignal,
  signal,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { GeoEntity } from '../../../interfaces/geography';
import { PlaceArtifact } from '../../../interfaces/place';
import { IconName } from '../../../core/config/icons.constants';
import { CatalogStore } from '../../../core/stores/catalog-store.service';
import { ContentStore } from '../../../core/stores/content-store.service';
import { COLOR_THEME } from '../../../core/theme/theme.service';
import { categoricalColor, NO_DATA, themedColor } from '../../../core/theme/palette';
import { formatNumber, formatPeriod } from '../../../core/i18n/format';
import { pluralCategory } from '../../../core/i18n/locale';
import { ValueFlag, valueFlag } from '../../../shared/analytics/flags';
import {
  LineChartComponent,
  LineSeries,
} from '../../../shared/charts/line-chart/line-chart.component';
import { CompositionBarComponent } from '../../../shared/ui/composition-bar/composition-bar.component';
import { IconComponent } from '../../../shared/ui/icon/icon.component';
import { KpiCardComponent } from '../../../shared/ui/kpi-card/kpi-card.component';
import { SourceChipComponent } from '../../../shared/ui/source-chip/source-chip.component';
import { bringStartIntoView, scrollTopOf } from '../../../shared/ui/tab-bar/tab-start';
import { ChildPlace } from '../place-children-table.component';
import { RowView } from '../place-dataset.component';
import { SectionView, StandOutView } from '../place-page.views';
import { AROUND_TAB, STAND_OUT_TAB, tabQuery } from '../place-tabs';
import {
  CategoryHighlight,
  featuredTrend,
  fingerprint,
  glanceRows,
  neighbourBars,
  overviewCompositions,
  ProfileRow,
  trendTiles,
} from './place-overview';
import { PlaceCategoryCardsComponent } from './category-cards/place-category-cards.component';
import { PlaceOverviewMapComponent } from './place-overview-map.component';
import { RankPlotComponent, RankPlotRow } from './rank-plot.component';
import { PlaceFingerprintComponent } from './fingerprint/place-fingerprint.component';
import { PlaceNeighbourBarsComponent } from './neighbour-bars/place-neighbour-bars.component';
import { PlaceDistributionComponent } from './distribution/place-distribution.component';
import { PlaceChangesComponent } from './changes/place-changes.component';
import { PlaceThemesComponent } from './themes/place-themes.component';
import { PlaceHereComponent } from './here/place-here.component';
import { PlaceInShortComponent } from '../sheet/place-in-short.component';
import { PlaceViewLinksComponent } from '../views/place-view-links.component';
import { PlaceStatStripComponent } from './stat-strip/place-stat-strip.component';
import { PlaceTrendTilesComponent } from './trend-tiles/place-trend-tiles.component';
import { PlacePreviewDirective } from '../../../shared/place-preview/place-preview.directive';
import { MorphLinkDirective } from '../../../shared/ui/view-transition/view-transition.directives';
import { PlaceNames } from '../../../shared/geography/place-names';

/** A headline value as the page works it out (the catalog's featured KPIs). */
export interface OverviewHeadline {
  readonly label: string;
  readonly icon: IconName | null;
  readonly value: string;
  readonly caption: string;
  readonly flag: ValueFlag | null;
  readonly view: RowView;
}

/** A phone: the map and the facts beside it are stacked and fill two screens. */
const NARROW_QUERY = '(max-width: 600px)';
/** The most neighbours named beside the map; the rest are on the Around tab. */
const NEIGHBOURS_SHOWN = 8;
/** The most stand-outs named on the Overview; the rest are on their tab. */
const STAND_OUTS_SHOWN = 4;

/**
 * The place page's Overview tab (2026-12-09, owner: "the most important metrics of each in cool graphs, and the map of
 * the place"): the place on a map among its neighbours, coloured by a key value the reader picks; the facts beside it
 * (population, area, where it lies, neighbours, places inside, where it stands out); a chart of where one key value of
 * each category sits among the places of its level; the longest key series drawn large; full bars; and a card per
 * category with its key values, each linked to its tab, its dataset, Explore and the map. Every value is one the
 * category's tab shows in full, with its sources.
 */
@Component({
  selector: 'lx-place-overview',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    MorphLinkDirective,
    PlacePreviewDirective,
    CompositionBarComponent,
    IconComponent,
    KpiCardComponent,
    LineChartComponent,
    PlaceCategoryCardsComponent,
    PlaceFingerprintComponent,
    PlaceNeighbourBarsComponent,
    PlaceDistributionComponent,
    PlaceChangesComponent,
    PlaceOverviewMapComponent,
    PlaceStatStripComponent,
    PlaceThemesComponent,
    PlaceHereComponent,
    PlaceInShortComponent,
    PlaceViewLinksComponent,
    PlaceTrendTilesComponent,
    RankPlotComponent,
    RouterLink,
    SourceChipComponent,
  ],
  templateUrl: './place-overview.component.html',
  styleUrl: './place-overview.component.scss',
})
export class PlaceOverviewComponent {
  readonly place = input.required<GeoEntity>();
  /**
   * The page opened as narrow as a phone's: the list of what is here then comes before the map. It keeps its place when the
   * phone is turned: moved, it would be made anew, and the page would jump and lose the keyboard focus inside it.
   */
  protected readonly narrow = !!globalThis.window?.matchMedia?.(NARROW_QUERY).matches;
  /** The place's own file, which its written views read (ADR-0104); null while it loads. */
  readonly file = input<PlaceArtifact | null>(null);
  readonly sections = input.required<readonly SectionView[]>();
  readonly highlights = input.required<readonly CategoryHighlight[]>();
  readonly profile = input.required<readonly ProfileRow[]>();
  readonly headlines = input<readonly OverviewHeadline[]>([]);
  readonly standOuts = input<readonly StandOutView[]>([]);
  readonly neighbours = input<readonly ChildPlace[]>([]);
  /** How many places lie inside this one, every level counted. */
  readonly childrenText = input('');
  readonly parent = input<{ readonly id: string; readonly name: string } | null>(null);
  /** "municipalities": the places of the level, in a sentence. */
  readonly levelNoun = input('');
  /** How many places of the level the values are ranked among; null on the country's page. */
  readonly peerCount = input<number | null>(null);
  /** The map draws the place's level. */
  readonly hasMap = input(false);
  /** The Overview is the tab shown: the map and the chart load only once it has been. */
  readonly active = input(true);
  /** Datasets published at the level without a value for the place (the place file's `missing`). */
  readonly missingCount = input(0);

  private readonly catalog = inject(CatalogStore);
  private readonly content = inject(ContentStore);
  private readonly placeNames = inject(PlaceNames);
  private readonly theme = inject(COLOR_THEME);
  private readonly mapFrame = viewChild<ElementRef<HTMLElement>>('mapFrame');

  /** The country publishes its knowledge (ADR-0100), so the themes may show. */
  protected readonly themesPublished = computed(() => !!this.catalog.country()?.knowledge);

  /** What the place in sentences reads; null until both have loaded, and where the country has no such view. */
  protected readonly inShort = computed(() => {
    const file = this.file();
    const view = this.content.view('one-page');
    return file && view ? { file, view } : null;
  });

  protected readonly tabQuery = tabQuery;
  protected readonly standOutTab = STAND_OUT_TAB;
  protected readonly aroundTab = AROUND_TAB;
  /** A click on another place on the map opens its page at its Overview (the default tab). */
  protected readonly keepQuery: Record<string, string> = {};

  protected readonly glance = computed(() => glanceRows(this.sections()));
  protected readonly trend = computed(() => featuredTrend(this.highlights()));
  protected readonly compositions = computed(() => overviewCompositions(this.sections()));

  protected readonly profileRows = computed<RankPlotRow[]>(() =>
    this.profile().map((p) => ({
      key: `${p.view.row.dataset.id}/${p.view.row.indicator.id}`,
      title: p.categoryName,
      icon: p.icon,
      tab: p.categoryId,
      subtitle: p.view.row.indicator.name,
      view: p.view,
    })),
  );

  /** The value the map is coloured by: the reader's pick, else the population, else the first ranked key value. */
  protected readonly mapRow = linkedSignal<RowView | null>(() => {
    const population = this.glance().population;
    return population?.explore ? population : (this.profile()[0]?.view ?? null);
  });
  protected readonly mapIndicator = computed(() => {
    const row = this.mapRow();
    return row ? { datasetId: row.row.dataset.id, indicatorId: row.row.indicator.id } : null;
  });
  protected readonly mapKey = computed(() => {
    const ref = this.mapIndicator();
    return ref ? `${ref.datasetId}/${ref.indicatorId}` : null;
  });

  /** Every ranked value per category at its position: the place's fingerprint. */
  protected readonly fingerprint = computed(() => fingerprint(this.sections()));
  /** How many values sit in the top and the bottom tenth, every category counted. */
  protected readonly tenths = computed(() =>
    this.fingerprint().reduce(
      (t, r) => ({
        top: t.top + r.top,
        bottom: t.bottom + r.bottom,
        ranked: t.ranked + r.dots.length,
      }),
      { top: 0, bottom: 0, ranked: 0 },
    ),
  );
  /** Values, categories and datasets on the page, and the share of the level's datasets with a value here. */
  protected readonly coverage = computed(() => {
    const highlights = this.highlights();
    const values = highlights.reduce((n, h) => n + h.valueCount, 0);
    const datasets = highlights.reduce((n, h) => n + h.datasetCount, 0);
    const published = datasets + this.missingCount();
    return {
      values,
      categories: highlights.length,
      datasets,
      published,
      share: published > 0 ? datasets / published : 0,
    };
  });
  protected readonly trends = computed(() => trendTiles(this.highlights()));
  /** The map's values (every place of the level), for the neighbours chart; empty until the map has them. */
  protected readonly mapValues = signal<{
    readonly period: string | null;
    readonly values: ReadonlyMap<string, number>;
    readonly colorFor?: (value: number) => string;
    readonly unranked?: ReadonlySet<string>;
  }>({ period: null, values: new Map() });
  /** A value's colour on the overview map, in the theme on screen. */
  protected readonly mapColor = computed(() => {
    const { colorFor } = this.mapValues();
    const theme = this.theme();
    return (value: number) => themedColor(colorFor?.(value) ?? NO_DATA, theme);
  });
  protected readonly neighbourBars = computed(() =>
    neighbourBars(
      this.mapValues().values,
      { id: this.place().id, name: this.placeNames.name(this.place().id) },
      this.neighbours(),
    ),
  );
  protected readonly neighbourPeriod = computed(() =>
    formatPeriod(this.mapValues().period ?? undefined),
  );

  protected onMapValues(shown: {
    readonly period: string | null;
    readonly values: ReadonlyMap<string, number>;
    readonly colorFor: (value: number) => string;
    readonly unranked?: ReadonlySet<string>;
  }): void {
    this.mapValues.set(shown);
  }

  protected readonly neighboursShown = computed(() => this.neighbours().slice(0, NEIGHBOURS_SHOWN));
  protected readonly moreNeighbours = computed(() =>
    Math.max(0, this.neighbours().length - NEIGHBOURS_SHOWN),
  );
  protected readonly standOutsShown = computed(() => this.standOuts().slice(0, STAND_OUTS_SHOWN));

  protected readonly trendSeries = computed<LineSeries[]>(() => {
    const t = this.trend();
    if (!t) {
      return [];
    }
    return [
      {
        id: t.row.indicator.id,
        name: this.place().name,
        color: categoricalColor(0, this.theme()),
        points: t.row.series.map((p) => ({
          period: p.period,
          value: p.value,
          flag: valueFlag(t.row.dataset, p.flag),
        })),
      },
    ];
  });

  protected sourcesOf(view: RowView) {
    return this.catalog.sources(view.row.dataset.sourceIds);
  }

  /** Colours the map by a row's indicator and brings the map into view. */
  protected showOnMap(view: RowView): void {
    this.mapRow.set(view);
    const frame = this.mapFrame()?.nativeElement;
    if (frame) {
      bringStartIntoView(frame, scrollTopOf(frame));
    }
  }

  protected pickRow(row: RankPlotRow): void {
    this.showOnMap(row.view);
  }

  protected peersText(n: number): string {
    const places = this.catalog.levelCount(this.place().level, n);
    return $localize`:Beside a place's map, how many places of its level its values are ranked among; PLACES is a counted level in words, e.g. Ranked among 3,181 municipalities@@placeOverview.glance.peers:Ranked among ${places}:places:`;
  }

  protected moreText(n: number): string {
    const count = formatNumber(n);
    return $localize`:Link after the first neighbours of a place to all of them on the Around tab, e.g. +4 more@@placeOverview.glance.moreNeighbours:+${count}:count: more`;
  }

  protected insideText(places: string): string {
    return $localize`:Link to the places inside a place, on its Around tab; PLACES is one or more counted levels in words, e.g. 55 municipalities@@placeOverview.glance.inside:${places}:places: inside`;
  }

  protected standOutCount(n: number): string {
    const count = formatNumber(n);
    switch (pluralCategory(n)) {
      case 'one':
        return $localize`:Link on a place's overview to the Stands out tab; exactly one value stands out@@placeOverview.standOut.countOne:${count}:count: value stands out`;
      case 'few':
        return $localize`:Link on a place's overview to the Stands out tab; a few values (Romanian 2–19) stand out@@placeOverview.standOut.countFew:${count}:count: values stand out`;
      default:
        return $localize`:Link on a place's overview to the Stands out tab; many values stand out@@placeOverview.standOut.countOther:${count}:count: values stand out`;
    }
  }
}
