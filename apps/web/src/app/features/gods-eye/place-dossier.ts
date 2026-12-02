import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MatButton, MatIconButton } from '@angular/material/button';
import { DatasetInfo, SourceInfo } from '../../domain/models/catalog';
import { ProfileGroup, ProfileRow } from '../../domain/analytics/place-profile';
import { GeoLevel } from '../../domain/models/geography';
import { Icon } from '../../shared/ui/icon';
import { SourceAttribution } from '../../shared/ui/source-attribution';
import { StatusTag } from '../../shared/ui/status-tag';
import { ViewState } from '../../shared/ui/view-state';
import { CsvValue, downloadCsv, slug } from '../../shared/util/export';
import { formatPeriod, formatRank, formatValue } from '../../shared/util/format';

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
  imports: [RouterLink, MatButton, MatIconButton, Icon, SourceAttribution, StatusTag, ViewState],
  template: `
    <header>
      <div>
        <div class="level">{{ place().levelLabel }}</div>
        <h2>{{ place().name }}</h2>
      </div>
      <button matIconButton type="button" aria-label="Close details" (click)="closed.emit()">
        <lx-icon name="close" />
      </button>
    </header>
    @for (fact of place().facts; track fact) {
      <p class="fact lx-muted">{{ fact }}</p>
    }
    <div class="actions">
      <button matButton="outlined" type="button" (click)="zoomTo.emit()">
        <lx-icon name="my_location" matButtonIcon /> Zoom to
      </button>
      <button
        matButton="outlined"
        type="button"
        (click)="exportCsv()"
        [disabled]="groups().length === 0"
      >
        <lx-icon name="download" matButtonIcon /> CSV
      </button>
      @if (place().parent; as parent) {
        <button matButton type="button" (click)="openParent.emit(parent.id)">
          Open {{ parent.name }}
        </button>
      }
    </div>

    @if (loading()) {
      <lx-view-state kind="loading" message="Loading every dataset…" />
    }
    @for (title of failed(); track title) {
      <p class="failed" role="alert"><lx-icon name="warning" /> {{ title }} could not be loaded.</p>
    }

    @for (g of groups(); track g.dataset.id) {
      <section [attr.aria-label]="g.dataset.title">
        <h3>
          <a [routerLink]="['/datasets', g.dataset.id]">{{ g.dataset.title }}</a>
          @if (g.dataset.status !== 'published') {
            <lx-status-tag [status]="g.dataset.status" />
          }
        </h3>
        <ul>
          @for (r of g.rows; track r.indicator.id) {
            <li [class.active]="key(g.dataset, r) === activeKey()">
              <div class="row-main">
                <span class="name">{{ r.indicator.name }}</span>
                <span class="value lx-num">{{ value(r) }}</span>
              </div>
              <div class="row-meta lx-muted">
                @if (r.period) {
                  {{ periodLabel(r) }} · {{ rankLabel(r) }} · {{ place().countryName }}:
                  {{ countryLabel(r) }}
                } @else {
                  No published value for this place
                }
                @if (r.indicator.formula) {
                  <span class="derived">· computed by Locatrix: {{ r.indicator.formula }}</span>
                } @else if (r.indicator.derivedLevels.includes(place().level)) {
                  <span class="derived">· computed by Locatrix as a sum of smaller areas</span>
                }
              </div>
              <button
                matIconButton
                type="button"
                class="map-it"
                [attr.aria-label]="'Show ' + r.indicator.name + ' on the map'"
                title="Show on the map"
                [disabled]="key(g.dataset, r) === activeKey()"
                (click)="mapIndicator.emit(key(g.dataset, r))"
              >
                <lx-icon name="map" />
              </button>
            </li>
          }
        </ul>
        <lx-source-attribution [sources]="g.sources" />
      </section>
    }
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 8px;
    }
    .level {
      font-size: 12px;
      font-weight: 600;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      color: var(--lx-text-secondary);
    }
    h2 {
      margin: 2px 0 0;
      font-size: 22px;
    }
    .fact {
      margin: 0;
      font-size: 13px;
    }
    .actions {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }
    .failed {
      display: flex;
      gap: 6px;
      align-items: center;
      margin: 0;
      font-size: 13px;
      color: #9b1c1c;
    }
    section {
      border-top: 1px solid var(--lx-border);
      padding-top: 10px;
    }
    h3 {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      align-items: center;
      margin: 0 0 6px;
      font-size: 14px;
    }
    h3 a {
      color: var(--lx-text);
    }
    ul {
      list-style: none;
      margin: 0 0 8px;
      padding: 0;
    }
    li {
      position: relative;
      padding: 6px 40px 6px 8px;
      border-radius: 8px;
    }
    li.active {
      background: #eef2ff;
    }
    .row-main {
      display: flex;
      justify-content: space-between;
      gap: 12px;
      font-size: 13px;
    }
    .value {
      font-weight: 600;
      white-space: nowrap;
    }
    .row-meta {
      font-size: 12px;
      margin-top: 2px;
    }
    .map-it {
      position: absolute;
      right: 0;
      top: 50%;
      transform: translateY(-50%);
    }
  `,
})
export class PlaceDossier {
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

  protected periodLabel(row: ProfileRow): string {
    return formatPeriod(row.period);
  }

  protected rankLabel(row: ProfileRow): string {
    return row.rank === null ? 'not ranked' : formatRank(row.rank, row.of);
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
      'country_value',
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
        r.countryValue,
        g.sources.map((s) => `${s.attribution} (${s.licence.name})`).join(' | '),
      ]),
    );
    downloadCsv(`${slug(place.name)}-profile.csv`, header, rows);
  }
}
