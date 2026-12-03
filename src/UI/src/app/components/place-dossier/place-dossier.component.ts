import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MatButton, MatIconButton } from '@angular/material/button';
import { MatTooltip } from '@angular/material/tooltip';
import { DatasetInfo, SourceInfo } from '../../interfaces/catalog';
import { ProfileGroup, ProfileRow } from '../../utils/place-profile';
import { GeoLevel } from '../../interfaces/geography';
import { IconComponent } from '../icon/icon.component';
import { SourceAttributionComponent } from '../source-attribution/source-attribution.component';
import { StatusTagComponent } from '../status-tag/status-tag.component';
import { ValueFlagComponent } from '../value-flag/value-flag.component';
import { ViewStateComponent } from '../view-state/view-state.component';
import { CsvValue, downloadCsv, slug } from '../../utils/export';
import { APP_CONFIG } from '../../constants/app-config.constants';
import { creditLines, credits, datasetCredit } from '../../utils/download-credits';
import { flagLegend } from '../../utils/flags';
import { formatPeriod, formatRank, formatValue } from '../../utils/format';
import { Verdict, verdictOf, verdictText } from '../../utils/color-scale';
import { lowerFirst } from '../../utils/text';
import { rankOrder } from '../../utils/insights';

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
    RouterLink,
    MatButton,
    MatIconButton,
    IconComponent,
    SourceAttributionComponent,
    StatusTagComponent,
    ValueFlagComponent,
    ViewStateComponent,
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

  readonly closed = output<void>();
  readonly zoomTo = output<void>();
  readonly mapIndicator = output<string>();
  readonly openParent = output<string>();

  private readonly appName = inject(APP_CONFIG).appName;

  protected key(dataset: DatasetInfo, row: ProfileRow): string {
    return `${dataset.id}/${row.indicator.id}`;
  }

  protected value(row: ProfileRow): string {
    return formatValue(row.value, row.indicator.unit, row.indicator.decimals);
  }

  protected countryLabel(row: ProfileRow): string {
    return formatValue(row.countryValue, row.indicator.unit, row.indicator.decimals);
  }

  /** Better or worse than the national value, for indicators with a direction (ADR-0015). */
  protected comparison(row: ProfileRow): { verdict: Verdict; text: string } | null {
    const direction = row.indicator.direction;
    // A coverage gap ("none mapped", ADR-0027) is not a measurement to compare.
    if (!direction || row.value === null || row.countryValue === null || row.flag?.coverageGap) {
      return null;
    }
    const verdict = verdictOf(row.value, row.countryValue, direction);
    return { verdict, text: lowerFirst(verdictText(verdict, this.place().countryName)) };
  }

  /** Explains the flags on a dataset's values for this place; null when none has one. */
  protected legend(group: DossierGroup): string | null {
    return flagLegend(group.rows.flatMap((r) => [r.flag, r.countryFlag]));
  }

  protected periodLabel(row: ProfileRow): string {
    return formatPeriod(row.period);
  }

  protected rankLabel(row: ProfileRow): string {
    return row.rank === null
      ? 'not ranked'
      : formatRank(row.rank, row.of, rankOrder(row.indicator.direction));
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
      'compared_with_country',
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
        r.of,
        rankOrder(r.indicator.direction),
        r.countryValue,
        r.countryFlag?.code ?? null,
        this.comparison(r)?.verdict ?? null,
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
