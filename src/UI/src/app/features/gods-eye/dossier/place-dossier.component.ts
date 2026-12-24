import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MatButton, MatIconButton } from '@angular/material/button';
import { MatTooltip } from '@angular/material/tooltip';
import { MatMenu, MatMenuContent, MatMenuItem, MatMenuTrigger } from '@angular/material/menu';
import {
  AppLink,
  compareLink,
  datasetLink,
  exploreLink,
  placeLink,
} from '../../../shared/url/app-links';
import { DatasetInfo, parseIndicatorKey, SourceInfo } from '../../../interfaces/catalog';
import { ProfileGroup, ProfileRow } from '../../../shared/analytics/place-profile';
import { GeoLevel } from '../../../interfaces/geography';
import { IconComponent } from '../../../shared/ui/icon/icon.component';
import { SourceAttributionComponent } from '../../../shared/ui/source-attribution/source-attribution.component';
import { StatusTagComponent } from '../../../shared/ui/status-tag/status-tag.component';
import { ValueFlagComponent } from '../../../shared/ui/value-flag/value-flag.component';
import { ViewStateComponent } from '../../../shared/ui/view-state/view-state.component';
import { CsvValue, downloadCsv, slug } from '../../../shared/export/export';
import { APP_CONFIG } from '../../../core/config/app-config.constants';
import { creditLines, credits, datasetCredit } from '../../../core/data/download-credits';
import { flagLegend, isJudged } from '../../../shared/analytics/flags';
import { formatNumber, formatPeriod, formatRank, formatValue } from '../../../core/i18n/format';
import {
  comparisonText,
  comparisonWithValue,
  indicatorReference,
  referenceVerdictClass,
  Verdict,
  verdictIcon,
  verdictOf,
  saysHigherLower,
} from '../../../shared/colour/color-scale';
import { IconName } from '../../../core/config/icons.constants';
import { lowerFirst } from '../../../core/i18n/text';
import { rankOrder } from '../../../shared/analytics/insights';
import { withKindLabel } from '../../../core/data/indicator-kind';
import {
  categoryLabel,
  CompositionPart,
  isBandBound,
  isRanked,
  partsOf,
  traitNotes,
  rankDirection,
} from '../../../shared/indicators/indicator-traits';
import { CompositionBarComponent } from '../../../shared/ui/composition-bar/composition-bar.component';
import { ValueDetailsButtonComponent } from '../../../shared/value-details/value-details-button.component';

export interface DossierPlace {
  readonly id: string;
  readonly name: string;
  readonly level: GeoLevel;
  readonly levelLabel: string;
  /** Short reference facts from the geography register (e.g. municipality counts). */
  readonly facts: readonly string[];
  readonly countryName: string;
  /** The area this place belongs to, when it can be opened on the map (e.g. the county of a municipality). */
  readonly parent?: { readonly id: string; readonly name: string };
  /** Level id → name in the catalog, for the computed-values notes of the CSV (falls back to the id). */
  readonly levelNames?: Readonly<Partial<Record<GeoLevel, string>>>;
}

/** One full bar of a dataset's parts in the dossier (ADR-0048). */
interface Composition {
  readonly id: string;
  readonly caption: string;
  readonly parts: readonly CompositionPart[];
  readonly total: number | null;
  readonly decimals: number;
}

/** Where an indicator of the dossier can be seen next (UX wave: an indicator offers its other views). */
interface RowViews {
  readonly name: string;
  readonly explore: AppLink;
  readonly compare: AppLink;
  readonly dataset: AppLink;
}

export interface DossierGroup extends ProfileGroup {
  readonly sources: readonly SourceInfo[];
}

/**
 * Place dossier: every published indicator for one place, each with its own period, rank among peers and the
 * country value, grouped by dataset with the dataset's attribution.
 */
@Component({
  selector: 'lx-place-dossier',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    MatTooltip,
    MatMenu,
    MatMenuContent,
    MatMenuItem,
    MatMenuTrigger,
    RouterLink,
    MatButton,
    MatIconButton,
    IconComponent,
    SourceAttributionComponent,
    StatusTagComponent,
    ValueFlagComponent,
    ViewStateComponent,
    CompositionBarComponent,
    ValueDetailsButtonComponent,
  ],
  templateUrl: './place-dossier.component.html',
  styleUrl: './place-dossier.component.scss',
})
export class PlaceDossierComponent {
  readonly place = input.required<DossierPlace>();
  readonly groups = input.required<readonly DossierGroup[]>();
  readonly loading = input(false);
  /** Titles of datasets whose observations could not be loaded. */
  readonly failed = input<readonly string[]>([]);
  /** Indicator key currently on the map. */
  readonly activeKey = input<string | null>(null);
  /**
   * Rank among places of a similar size in words, by indicator key (`<dataset>/<indicator>`), for the rows the place
   * file gives (ADR-0037, `bandRankWords`); none for rows read from the observations.
   */
  readonly bandRanks = input<ReadonlyMap<string, string>>(new Map());
  /**
   * What the map shows for the place when its values are computed (a % change, ADR-0030), under the row of the
   * indicator on the map: the label, the value and its inputs. Null when the map shows the published values.
   */
  readonly activeNote = input<string | null>(null);

  readonly closed = output<void>();
  readonly zoomTo = output<void>();
  readonly mapIndicator = output<string>();
  readonly openParent = output<string>();

  private readonly appName = inject(APP_CONFIG).appName;

  /** The place's own page (the name in the header links there), at the indicator on the map when it has it. */
  protected readonly placePage = computed<AppLink>(() => {
    const active = this.activeKey();
    const shown = this.groups().some((g) => g.rows.some((r) => this.key(g.dataset, r) === active));
    return placeLink(this.place().id, active && shown ? parseIndicatorKey(active) : null);
  });

  /** An indicator's other views, for its "Other views" menu: Explore and Compare at this place, its dataset page. */
  protected views(dataset: DatasetInfo, row: ProfileRow): RowViews {
    const ref = { datasetId: dataset.id, indicatorId: row.indicator.id };
    const place = this.place();
    return {
      name: row.indicator.name,
      explore: exploreLink(ref, { level: place.level, period: row.period, place: place.id }),
      compare: compareLink(ref, [place.id]),
      dataset: datasetLink(dataset.id, row.indicator.id),
    };
  }

  /** Accessible name of an indicator's "Other views" button. */
  protected viewsLabel(row: ProfileRow): string {
    return $localize`:Accessible name of the button that opens the other views of an indicator in the place details on the map@@mapUx.dossier.views:Other views of ${row.indicator.name}:indicator:`;
  }

  protected key(dataset: DatasetInfo, row: ProfileRow): string {
    return `${dataset.id}/${row.indicator.id}`;
  }

  protected value(row: ProfileRow): string {
    return this.formatted(row, row.value);
  }

  protected countryLabel(row: ProfileRow): string {
    return this.formatted(row, row.countryValue);
  }

  /** A value in the row's unit, or a categorical value's label (ADR-0048). */
  private formatted(row: ProfileRow, value: number | null): string {
    return (
      (value !== null && categoryLabel(row.indicator, value)) ||
      formatValue(value, row.indicator.unit, row.indicator.decimals)
    );
  }

  /** Whether the row says a rank (ADR-0048: never for sensitive or categorical values). */
  protected ranked(row: ProfileRow): boolean {
    return isRanked(row.indicator);
  }

  /** Whether the row may be put on the map on its own (a band's bound may not, ADR-0041 amendment). */
  protected mappable(group: DossierGroup, row: ProfileRow): boolean {
    return !isBandBound(group.dataset.indicators, row.indicator.id);
  }

  /**
   * The band around the row's value in the same period (ADR-0041 amendment): "10th–90th percentile of the models:
   * 1.2 – 2.3 °C"; null when the indicator has no band or the place has no value of a bound.
   */
  protected band(group: DossierGroup, row: ProfileRow): string | null {
    const band = row.indicator.band;
    if (!band || row.period === null) {
      return null;
    }
    const at = (id: string) =>
      group.rows.find((r) => r.indicator.id === id && r.period === row.period)?.value ?? null;
    const low = at(band.low);
    const high = at(band.high);
    if (low === null || high === null) {
      return null;
    }
    const unit = row.indicator.unit;
    const decimals = row.indicator.decimals;
    return `${band.label}: ${formatNumber(low, decimals)} – ${formatValue(high, unit, decimals)}`;
  }

  /**
   * The full bars of a dataset (ADR-0048): for each total its rows' parts name (`partOf`), every part in catalog order
   * with its value in the total's period, and the total; none when no row is a part.
   */
  protected compositions(group: DossierGroup): Composition[] {
    const totals = [
      ...new Set(group.rows.flatMap((r) => (r.indicator.partOf ? [r.indicator.partOf] : []))),
    ];
    return totals.flatMap((totalId) => {
      const total = group.rows.find((r) => r.indicator.id === totalId);
      if (!total || total.period === null) {
        return [];
      }
      const parts = partsOf(
        group.rows.map((r) => ({ ...r, id: r.indicator.id, partOf: r.indicator.partOf })),
        totalId,
      ).map((r) => ({
        id: r.indicator.id,
        label: r.indicator.name,
        value: r.period === total.period ? r.value : null,
      }));
      return [
        {
          id: totalId,
          caption: `${total.indicator.name}, ${formatPeriod(total.period)}`,
          parts,
          total: total.value,
          decimals: total.indicator.decimals,
        },
      ];
    });
  }

  /** The sensitivity notes and money bases of a dataset's rows, each once (ADR-0048, ADR-0046). */
  protected notes(group: DossierGroup): string[] {
    return [...new Set(group.rows.flatMap((r) => traitNotes(r.indicator)))];
  }

  /**
   * The value against its reference, as on the map (`indicatorReference`): the national value of a rate, else the
   * average of the peers; better/worse with a direction (ADR-0015), else higher/lower. The average is given in words
   * with its value, since the row shows only the national one.
   */
  protected comparison(row: ProfileRow): {
    verdict: Verdict;
    /** For the CSV: better/worse/same, or higher/lower/same without a direction. */
    word: string;
    text: string;
    icon: IconName | null;
    tone: string;
    reference: { label: string; value: number };
    /** Against a cited target (ADR-0057): the act, linked; the row already gives the country's value. */
    citation?: { text: string; url: string };
  } | null {
    // A coverage gap (ADR-0027) or a small group (ADR-0103) is not judged against a reference.
    if (row.value === null || !isJudged(row.flag)) {
      return null;
    }
    const reference = indicatorReference(
      row.average !== null && row.average !== undefined ? [row.average] : [],
      row.indicator,
      { value: row.countryValue ?? undefined, label: this.place().countryName },
      row.period ?? undefined,
    );
    if (!reference) {
      return null;
    }
    const verdict = verdictOf(row.value, reference.value, reference.direction);
    const format = (v: number) => formatValue(v, row.indicator.unit, row.indicator.decimals);
    const text = lowerFirst(comparisonText(verdict, reference));
    const above = saysHigherLower(reference.sense);
    return {
      verdict,
      word: above && verdict !== 'same' ? (verdict === 'better' ? 'higher' : 'lower') : verdict,
      reference: { label: reference.heading ?? reference.label, value: reference.value },
      // A cited target (ADR-0057): "below the EU-wide 2030 target (78 %), shown for comparison", its act linked.
      text: reference.cited
        ? lowerFirst(comparisonWithValue(verdict, reference, format))
        : reference.heading
          ? `${text} (${format(reference.value)})`
          : text,
      icon: verdictIcon(verdict, reference.sense),
      tone: referenceVerdictClass(verdict, reference),
      ...(reference.cited
        ? { citation: { text: reference.cited.citation, url: reference.cited.url } }
        : {}),
    };
  }

  /** Explains the flags on a dataset's values for this place; null when none has one. */
  protected legend(group: DossierGroup): string | null {
    return flagLegend(group.rows.flatMap((r) => [r.flag, r.countryFlag]));
  }

  /** "2024", or "2021–2050, Modelled (RCP4.5)" for a modelled indicator (ADR-0041). */
  protected periodLabel(row: ProfileRow): string {
    return withKindLabel(formatPeriod(row.period), row.indicator);
  }

  protected rankLabel(row: ProfileRow): string {
    return row.rank === null
      ? $localize`:A value without a rank among its peers (e.g. a coverage gap)@@places.placeDossier.notRanked:not ranked`
      : formatRank(row.rank, row.of, rankOrder(rankDirection(row.indicator)));
  }

  /** "Show Population on the map": the map button's accessible name. */
  protected showLabel(row: ProfileRow): string {
    const name = row.indicator.name;
    return $localize`:Accessible name of the button that maps an indicator@@places.placeDossier.showIndicator:Show ${name}:indicator: on the map`;
  }

  protected exportCsv(): void {
    const place = this.place();
    const header = [
      'place_id',
      'place',
      'dataset',
      'indicator',
      'period',
      'value',
      'unit',
      'flag',
      'flag_meaning',
      'rank',
      'of',
      'rank_1_is',
      'country_value',
      'country_flag',
      'compared_with',
      'reference_value',
      'comparison',
      // A categorical value's label (ADR-0048) and the row's sensitivity note and money basis (ADR-0046).
      'value_label',
      'note',
      'attribution',
      'licence',
    ];
    const rows: CsvValue[][] = this.groups().flatMap((g) =>
      g.rows.map((r) => [
        place.id,
        place.name,
        g.dataset.id,
        r.indicator.id,
        r.period,
        r.value,
        r.indicator.unit,
        r.flag?.code ?? null,
        r.flag?.described ? r.flag.label : null,
        r.rank,
        isRanked(r.indicator) ? r.of : null,
        isRanked(r.indicator) ? rankOrder(rankDirection(r.indicator)) : null,
        r.countryValue,
        r.countryFlag?.code ?? null,
        this.comparison(r)?.reference.label ?? null,
        this.comparison(r)?.reference.value ?? null,
        this.comparison(r)?.word ?? null,
        r.value === null ? null : categoryLabel(r.indicator, r.value),
        traitNotes(r.indicator).join(' | ') || null,
        g.sources.map((s) => `${s.attribution} (${s.licence.name})`).join(' | '),
        // The dataset's own licence (ODbL for OpenStreetMap data, ADR-0018) replaces its sources'.
        g.dataset.licence?.name ?? [...new Set(g.sources.map((s) => s.licence.name))].join(' | '),
      ]),
    );
    // Values of the place and of the country, so every level an indicator is computed at is noted.
    const levelName = (l: GeoLevel) => place.levelNames?.[l] ?? l;
    const notes = creditLines(
      credits(
        this.groups().map((g) =>
          datasetCredit(g.dataset, g.sources, {
            appName: this.appName,
            indicatorIds: g.rows.map((r) => r.indicator.id),
            levelName,
          }),
        ),
        this.appName,
      ),
    );
    downloadCsv(`${slug(place.name)}-profile.csv`, header, rows, notes);
  }
}
