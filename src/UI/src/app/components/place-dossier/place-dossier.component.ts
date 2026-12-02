import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MatButton, MatIconButton } from '@angular/material/button';
import { DatasetInfo, SourceInfo } from '../../interfaces/catalog';
import { ProfileGroup, ProfileRow } from '../../utils/place-profile';
import { GeoLevel } from '../../interfaces/geography';
import { IconComponent } from '../icon/icon.component';
import { SourceAttributionComponent } from '../source-attribution/source-attribution.component';
import { StatusTagComponent } from '../status-tag/status-tag.component';
import { ViewStateComponent } from '../view-state/view-state.component';
import { CsvValue, downloadCsv, slug } from '../../utils/export';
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
    RouterLink,
    MatButton,
    MatIconButton,
    IconComponent,
    SourceAttributionComponent,
    StatusTagComponent,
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
    if (!direction || row.value === null || row.countryValue === null) {
      return null;
    }
    const verdict = verdictOf(row.value, row.countryValue, direction);
    return { verdict, text: lowerFirst(verdictText(verdict, this.place().countryName)) };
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
      'rank',
      'of',
      'rank_1_is',
      'country_value',
      'compared_with_country',
      'attribution',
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
        r.rank,
        r.of,
        rankOrder(r.indicator.direction),
        r.countryValue,
        this.comparison(r)?.verdict ?? null,
        g.sources.map((s) => `${s.attribution} (${s.licence.name})`).join(' | '),
      ]),
    );
    downloadCsv(`${slug(place.name)}-profile.csv`, header, rows);
  }
}
