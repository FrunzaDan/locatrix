import { ChangeDetectionStrategy, Component, computed, effect, inject, input } from '@angular/core';
import { DOCUMENT } from '@angular/common';
import { rxResource } from '@angular/core/rxjs-interop';
import { Title } from '@angular/platform-browser';
import { Router, RouterLink } from '@angular/router';
import { MatButton } from '@angular/material/button';
import { APP_CONFIG } from '../../constants/app-config.constants';
import { IconName } from '../../constants/icons.constants';
import { GeoLevel } from '../../interfaces/geography';
import { PlaceLatest } from '../../interfaces/place';
import { CatalogStore } from '../../services/catalog-store.service';
import { LocatrixDataSource } from '../../services/data-source.service';
import { GeographyStore } from '../../services/geography-store.service';
import { PlaceStore } from '../../services/place-store.service';
import {
  comparisonText,
  indicatorReference,
  verdictClass,
  verdictIcon,
  verdictOf,
} from '../../utils/color-scale';
import { creditLines, credits, datasetCredit } from '../../utils/download-credits';
import { downloadCsv, slug } from '../../utils/export';
import { valueFlag, ValueFlag } from '../../utils/flags';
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
  placeRows,
  STAND_OUT_MIN_PEERS,
  STAND_OUT_SHARE,
  standOuts,
} from '../../utils/place-file';
import { valueOf } from '../../utils/resource-value';
import { bandRankWords, percentileWords } from '../../utils/distribution';
import { rankOrder } from '../../utils/insights';
import { lowerFirst } from '../../utils/text';
import { CopyLinkComponent } from '../copy-link/copy-link.component';
import { DataDisclaimerComponent } from '../data-disclaimer/data-disclaimer.component';
import { IconComponent } from '../icon/icon.component';
import { KpiCardComponent } from '../kpi-card/kpi-card.component';
import { PageHeaderComponent } from '../page-header/page-header.component';
import { SourceAttributionComponent } from '../source-attribution/source-attribution.component';
import { SparklineComponent } from '../sparkline/sparkline.component';
import { StatusTagComponent } from '../status-tag/status-tag.component';
import { ValueFlagComponent } from '../value-flag/value-flag.component';
import { ViewStateComponent } from '../view-state/view-state.component';
import { ChildPlace, PlaceChildrenTableComponent } from './place-children-table.component';
import { ImageExportComponent } from '../image-export/image-export.component';
import { dataDisclaimer } from '../../utils/download-credits';
import { ImageFooter } from '../../utils/image-credits';
import { kindLabel } from '../../utils/indicator-kind';

/** How a value compares with its reference, in words and an icon (never colour alone, ADR-0015). */
interface Comparison {
  readonly text: string;
  readonly icon: IconName | null;
  readonly tone: string;
}

/** One indicator row as the page shows it, worked out once per file. */
interface RowView {
  readonly row: PlaceIndicatorRow;
  readonly latest: PlaceLatest | undefined;
  readonly value: string;
  readonly flag: ValueFlag | null;
  readonly period: string;
  readonly comparison: Comparison | null;
  readonly rank: string | null;
  readonly percentile: string | null;
  readonly bandRank: string | null;
  /** Explore with this indicator, the place's level and the place; null when the level has no map. */
  readonly explore: Readonly<Record<string, string>> | null;
  readonly mapLabel: string;
  readonly computed: 'formula' | 'sum' | null;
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
    PlaceChildrenTableComponent,
    SourceAttributionComponent,
    SparklineComponent,
    StatusTagComponent,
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
  protected readonly appName = inject(APP_CONFIG).appName;
  /** For the printed page's last lines (shown in print only): the day it is printed and the page's address. */
  protected readonly printedOn = formatDate(new Date().toISOString());
  protected readonly pageLink = inject(DOCUMENT).location.href;

  /** "Modelled (RCP4.5)" under a modelled indicator's name in the values table; null when observed (ADR-0041). */
  protected readonly kindOf = kindLabel;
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

  protected readonly categories = computed(() => {
    const file = this.place();
    const order = (this.catalog.catalog()?.categories ?? []).map((c) => c.id);
    return file ? placeCategories(file, this.catalog.datasets(), order) : [];
  });
  private readonly rows = computed(() => placeRows(this.categories()));

  /** Each category with its datasets and their rows, worked out once per file. */
  protected readonly tables = computed(() => {
    const views = new Map(this.rows().map((r) => [r, this.rowView(r)] as const));
    return this.categories().map((c) => ({
      id: c.id,
      name: this.catalog.categoryName(c.id),
      datasets: c.datasets.map((g) => ({
        dataset: g.dataset,
        rows: g.rows.map((r) => views.get(r)!),
      })),
    }));
  });
  /** What a downloaded image of each category card says under it (wave 11, agent E; owner, question 6), by category id. */
  protected readonly cardFooters = computed(() => {
    const place = this.entity()?.name ?? '';
    const app = this.appName;
    const disclaimer = dataDisclaimer(app);
    return new Map(
      this.tables().map((c): [string, ImageFooter] => {
        const notes = c.datasets.flatMap((d) =>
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
        const sourceIds = [...new Set(c.datasets.flatMap((d) => d.dataset.sourceIds))];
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
    this.tables().flatMap((c) => c.datasets.flatMap((d) => d.rows)),
  );

  protected readonly headlines = computed(() => {
    const views = new Map(this.views().map((v) => [v.row, v] as const));
    return placeHeadlines(this.rows(), this.catalog.featured()?.kpis ?? []).map((h) => {
      const view = views.get(h.row)!;
      return {
        label: h.label,
        value: view.value,
        flag: view.flag,
        caption: [view.period, view.rank].filter((t): t is string => !!t).join(' · '),
      };
    });
  });

  protected readonly standOuts = computed<StandOutView[]>(() => {
    if (this.isCountry()) {
      return [];
    }
    const views = new Map(this.views().map((v) => [v.row, v] as const));
    return standOuts(this.rows()).map((s) => {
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

  protected readonly neighbours = computed<ChildPlace[]>(() =>
    (this.place()?.neighbours ?? [])
      .map((id) => ({ id, name: this.geography.name(id) }))
      .sort((a, b) => a.name.localeCompare(b.name, 'ro')),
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

  /** Each source of the datasets on the page once. */
  protected readonly sources = computed(() =>
    this.catalog.sources([
      ...new Set(this.categories().flatMap((c) => c.datasets.flatMap((d) => d.dataset.sourceIds))),
    ]),
  );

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
    const fromFile =
      placeHeadlines(this.rows(), this.catalog.featured()?.kpis ?? [])[0]?.row ?? this.rows()[0];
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
    const groups = this.categories().flatMap((c) => c.datasets);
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
      placeCsvRows(file, this.rows()),
      notes,
    );
  }

  private rowView(row: PlaceIndicatorRow): RowView {
    const latest = row.entry.latest;
    const { indicator, dataset } = row;
    const direction = indicator.direction;
    const flag = valueFlag(dataset, latest?.flag);
    const level = this.mapLevel();
    const name = indicator.name;
    // The country is the reference: it ranks among nothing.
    const ranked =
      !this.isCountry() && latest?.rank !== undefined && latest.rank !== null && latest.of >= 2
        ? { rank: latest.rank, of: latest.of, percentile: latest.percentile ?? null }
        : null;
    const rank = ranked ? formatRank(ranked.rank, ranked.of, rankOrder(direction)) : null;
    return {
      row,
      latest,
      value: formatValue(latest?.value, indicator.unit, indicator.decimals),
      flag,
      period: formatPeriod(latest?.period),
      comparison: flag?.coverageGap ? null : this.comparison(row),
      rank,
      percentile: percentileWords(ranked, direction, this.levelNoun()),
      bandRank:
        ranked && latest?.bandOf
          ? bandRankWords(
              latest,
              this.place()?.peers.band,
              direction,
              this.catalog.levelCount(this.level(), latest.bandOf),
            )
          : null,
      explore:
        level && this.entity()
          ? {
              dataset: dataset.id,
              indicator: indicator.id,
              level,
              place: this.entity()!.id,
              ...(latest ? { period: latest.period } : {}),
            }
          : null,
      mapLabel: $localize`:Accessible name of the link that maps an indicator in Explore, e.g. Show Population on the map@@placePage.page.mapIndicator:Show ${name}:indicator: on the map`,
      computed: indicator.formula
        ? 'formula'
        : this.level() && indicator.derivedLevels.includes(this.level()!)
          ? 'sum'
          : null,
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
    );
    if (!reference) {
      return null;
    }
    const verdict = verdictOf(latest.value, reference.value, reference.direction);
    const text = comparisonText(verdict, reference);
    return {
      text: reference.heading
        ? `${text} (${formatValue(reference.value, row.indicator.unit, row.indicator.decimals)})`
        : text,
      icon: verdictIcon(verdict, reference.sense),
      tone: verdictClass(verdict, reference.sense),
    };
  }
}
