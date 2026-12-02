import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MatButton } from '@angular/material/button';
import { MatTableModule } from '@angular/material/table';
import { firstValueFrom } from 'rxjs';
import { CatalogStore } from '../../data-access/catalog-store';
import { LocatrixDataSource } from '../../data-access/data-source';
import { GeographyStore } from '../../data-access/geography-store';
import { ObservationStore } from '../../data-access/observation-store';
import { Icon } from '../../shared/ui/icon';
import { PageHeader } from '../../shared/ui/page-header';
import { StatusTag } from '../../shared/ui/status-tag';
import { ViewState } from '../../shared/ui/view-state';
import { CsvValue, downloadCsv } from '../../shared/util/export';
import { formatDate, formatNumber, formatPeriod, unitLabel } from '../../shared/util/format';

/** Dataset detail: metadata, licence and attribution, indicators, provenance and downloads. */
@Component({
  selector: 'lx-dataset-detail-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, MatButton, MatTableModule, Icon, PageHeader, StatusTag, ViewState],
  template: `
    <a routerLink="/datasets" class="back"><lx-icon name="arrow_back" /> All datasets</a>

    @if (dataset(); as d) {
      <lx-page-header [eyebrow]="d.category" [title]="d.title" [subtitle]="d.description">
        <div class="header-actions">
          @if (firstIndicator(); as ind) {
            <a
              matButton="filled"
              [routerLink]="['/explore']"
              [queryParams]="{ dataset: d.id, indicator: ind }"
            >
              <lx-icon name="map" matButtonIcon /> Explore on map
            </a>
          }
          <a matButton="outlined" [href]="jsonUrl()" [attr.download]="d.id + '.json'">
            <lx-icon name="download" matButtonIcon /> JSON
          </a>
          <button matButton="outlined" type="button" (click)="downloadCsv()" [disabled]="csvBusy()">
            <lx-icon
              [name]="csvBusy() ? 'progress_activity' : 'download'"
              [class.spin]="csvBusy()"
              matButtonIcon
            />
            CSV
          </button>
        </div>
      </lx-page-header>
      @if (csvError()) {
        <p class="error" role="alert"><lx-icon name="cancel" /> {{ csvError() }}</p>
      }

      <div class="layout">
        <section class="lx-card">
          <h2>Overview</h2>
          <dl class="meta">
            <div>
              <dt>Status</dt>
              <dd><lx-status-tag [status]="d.status" /></dd>
            </div>
            <div>
              <dt>Coverage</dt>
              <dd>
                {{ period(d.periods[0]) }} – {{ period(d.periods.at(-1)) }} ({{ d.periods.length }}
                periods)
              </dd>
            </div>
            <div>
              <dt>Resolution</dt>
              <dd>{{ d.temporalResolution }}</dd>
            </div>
            <div>
              <dt>Source update frequency</dt>
              <dd>{{ d.updateFrequency }}</dd>
            </div>
            <div>
              <dt>Geographic levels</dt>
              <dd>{{ levelNames() }}</dd>
            </div>
            <div>
              <dt>Entities</dt>
              <dd class="lx-num">{{ number(d.entityCount) }}</dd>
            </div>
            <div>
              <dt>Observations</dt>
              <dd class="lx-num">{{ number(d.observationCount) }}</dd>
            </div>
            <div>
              <dt>Version</dt>
              <dd>
                <code>{{ d.version }}</code>
              </dd>
            </div>
          </dl>
          @if (d.tags.length) {
            <div class="tags">
              @for (t of d.tags; track t) {
                <span class="tag">{{ t }}</span>
              }
            </div>
          }
        </section>

        <section class="lx-card">
          <h2>Sources and licences</h2>
          @for (s of sources(); track s.id) {
            <div class="source">
              <div class="source-head">
                <a [href]="s.url" target="_blank" rel="noopener">{{ s.name }}</a>
                <lx-status-tag [status]="s.licence.commercialUse" />
              </div>
              <div class="lx-muted">
                {{ s.publisher }} ·
                <a [href]="s.licence.url" target="_blank" rel="noopener">{{ s.licence.name }}</a>
              </div>
              <div class="attribution">Required attribution: “{{ s.attribution }}”</div>
            </div>
          }
        </section>
      </div>

      <section class="lx-card">
        <h2>Indicators</h2>
        <div class="table-scroll">
          <table mat-table [dataSource]="d.indicators" class="lx-table">
            <ng-container matColumnDef="name">
              <th mat-header-cell *matHeaderCellDef>Indicator</th>
              <td mat-cell *matCellDef="let i">
                <div class="ind-name">{{ i.name }}</div>
                <div class="lx-muted small">{{ i.description }}</div>
                @if (i.formula) {
                  <div class="small">Computed by Locatrix: {{ i.formula }}</div>
                }
              </td>
            </ng-container>
            <ng-container matColumnDef="unit">
              <th mat-header-cell *matHeaderCellDef>Unit</th>
              <td mat-cell *matCellDef="let i">{{ unit(i.unit) }}</td>
            </ng-container>
            <ng-container matColumnDef="aggregation">
              <th mat-header-cell *matHeaderCellDef>Aggregation</th>
              <td mat-cell *matCellDef="let i">
                {{ i.aggregation === 'sum' ? 'Additive (sum)' : 'Not additive' }}
              </td>
            </ng-container>
            <ng-container matColumnDef="derived">
              <th mat-header-cell *matHeaderCellDef>Derived by Locatrix at</th>
              <td mat-cell *matCellDef="let i">
                {{
                  i.formula
                    ? 'All levels'
                    : i.derivedLevels.length
                      ? levelList(i.derivedLevels)
                      : '–'
                }}
              </td>
            </ng-container>
            <ng-container matColumnDef="map">
              <th mat-header-cell *matHeaderCellDef><span class="lx-visually-hidden">Map</span></th>
              <td mat-cell *matCellDef="let i" class="right">
                @if (firstIndicator()) {
                  <a
                    [routerLink]="['/explore']"
                    [queryParams]="{ dataset: d.id, indicator: i.id }"
                    [attr.aria-label]="'Map ' + i.name"
                  >
                    <lx-icon name="map" />
                  </a>
                }
              </td>
            </ng-container>
            <tr mat-header-row *matHeaderRowDef="indicatorColumns"></tr>
            <tr mat-row *matRowDef="let row; columns: indicatorColumns"></tr>
          </table>
        </div>
      </section>

      <section class="lx-card">
        <h2>Provenance</h2>
        <dl class="meta">
          <div>
            <dt>Retrieved</dt>
            <dd>{{ date(d.provenance.retrievedAt) }}</dd>
          </div>
          <div>
            <dt>Source last updated</dt>
            <dd>
              {{
                d.provenance.sourceUpdatedAt
                  ? date(d.provenance.sourceUpdatedAt)
                  : 'Not published by source'
              }}
            </dd>
          </div>
          <div>
            <dt>Geography edition</dt>
            <dd>{{ d.provenance.geographyEdition }}</dd>
          </div>
        </dl>
        @if (d.provenance.notes.length) {
          <h3>Notes</h3>
          <ul class="notes">
            @for (n of d.provenance.notes; track $index) {
              <li>{{ n }}</li>
            }
          </ul>
        }
        <h3>Source URLs</h3>
        <ul class="urls">
          @for (u of visibleUrls(); track u) {
            <li>
              <a [href]="u" target="_blank" rel="noopener">{{ u }}</a>
            </li>
          }
        </ul>
        @if (d.provenance.sourceUrls.length > visibleUrls().length) {
          <button matButton type="button" (click)="showAllUrls.set(true)">
            Show all {{ d.provenance.sourceUrls.length }} URLs
          </button>
        }
      </section>
    } @else if (catalog.error()) {
      <lx-view-state kind="error" message="The dataset catalog could not be loaded." />
    } @else if (catalog.isLoading()) {
      <lx-view-state kind="loading" message="Loading dataset…" />
    } @else {
      <lx-view-state
        kind="empty"
        [message]="'Dataset “' + id() + '” was not found in the catalog.'"
      />
    }
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: 16px;
    }
    .back {
      font-size: 13px;
      color: var(--lx-text-secondary);
      text-decoration: none;
      display: inline-flex;
      gap: 6px;
      align-items: center;
    }
    .header-actions {
      display: flex;
      gap: 8px;
      flex-wrap: wrap;
    }
    .layout {
      display: grid;
      grid-template-columns: minmax(0, 3fr) minmax(0, 2fr);
      gap: 16px;
    }
    h2 {
      margin: 0 0 12px;
      font-size: 16px;
    }
    h3 {
      margin: 16px 0 6px;
      font-size: 13px;
      color: var(--lx-text-secondary);
    }
    .meta {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
      gap: 12px 20px;
      margin: 0;
    }
    dt {
      font-size: 11px;
      color: var(--lx-text-secondary);
      text-transform: uppercase;
      letter-spacing: 0.04em;
      margin-bottom: 2px;
    }
    dd {
      margin: 0;
      font-size: 14px;
    }
    .tags {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      margin-top: 16px;
    }
    .tag {
      font-size: 12px;
      padding: 2px 8px;
      border-radius: 999px;
      background: var(--lx-bg);
      border: 1px solid var(--lx-border);
    }
    .source {
      padding: 10px 0;
      border-bottom: 1px solid var(--lx-border);
      display: flex;
      flex-direction: column;
      gap: 4px;
      font-size: 13px;
    }
    .source:last-child {
      border-bottom: none;
    }
    .source-head {
      display: flex;
      justify-content: space-between;
      gap: 8px;
      align-items: center;
      font-weight: 600;
    }
    .attribution {
      font-size: 12px;
    }
    .ind-name {
      font-weight: 500;
    }
    .small {
      font-size: 12px;
    }
    .right {
      text-align: right;
    }
    .table-scroll {
      overflow-x: auto;
    }
    .notes,
    .urls {
      margin: 0;
      padding-left: 18px;
      font-size: 13px;
      line-height: 1.6;
    }
    .urls {
      word-break: break-all;
    }
    .error {
      color: #b42318;
      font-size: 13px;
      margin: 0;
    }
    @media (max-width: 1100px) {
      .layout {
        grid-template-columns: 1fr;
      }
    }
  `,
})
export class DatasetDetailPage {
  protected readonly catalog = inject(CatalogStore);
  private readonly geography = inject(GeographyStore);
  private readonly observations = inject(ObservationStore);
  private readonly dataSource = inject(LocatrixDataSource);

  /** Route parameter (router input binding). */
  readonly id = input.required<string>();

  protected readonly dataset = computed(() => this.catalog.dataset(this.id()));
  protected readonly sources = computed(() =>
    this.catalog.sources(this.dataset()?.sourceIds ?? []),
  );
  protected readonly firstIndicator = computed(() => {
    const d = this.dataset();
    // Only offer the map when the dataset has a level that the map can draw.
    return d && d.geoLevels.some((l) => this.catalog.country()?.boundaries[l])
      ? d.indicators[0]?.id
      : undefined;
  });
  protected readonly indicatorColumns = ['name', 'unit', 'aggregation', 'derived', 'map'];
  protected readonly jsonUrl = computed(() => {
    const d = this.dataset();
    return d ? this.dataSource.artifactUrl(d.observationsPath) : '';
  });
  protected readonly levelNames = computed(() => this.levelList(this.dataset()?.geoLevels ?? []));

  protected readonly showAllUrls = signal(false);
  protected readonly visibleUrls = computed(() => {
    const urls = this.dataset()?.provenance.sourceUrls ?? [];
    return this.showAllUrls() ? urls : urls.slice(0, 5);
  });

  protected readonly csvBusy = signal(false);
  protected readonly csvError = signal<string | null>(null);

  /** CSV in long format with entity names and units, plus attribution lines required by the licences. */
  protected async downloadCsv(): Promise<void> {
    const d = this.dataset();
    if (!d) {
      return;
    }
    this.csvBusy.set(true);
    this.csvError.set(null);
    try {
      const index = await firstValueFrom(this.observations.index(d.id));
      const indicators = new Map(d.indicators.map((i) => [i.id, i] as const));
      const attribution = this.sources()
        .map((s) => `${s.attribution} (${s.licence.name})`)
        .join(' | ');
      const rows: CsvValue[][] = index.artifact.rows.map(([indicator, geo, period, value]) => {
        const entity = this.geography.entity(geo);
        return [
          indicator,
          geo,
          entity?.name ?? '',
          entity?.level ?? '',
          period,
          value,
          indicators.get(indicator)?.unit ?? '',
        ];
      });
      rows.push(['# ' + attribution, '', '', '', '', null, '']);
      downloadCsv(
        `${d.id}-${d.version}.csv`,
        ['indicator', 'geo_id', 'geo_name', 'geo_level', 'period', 'value', 'unit'],
        rows,
      );
    } catch {
      this.csvError.set('The observations could not be loaded, so the CSV was not created.');
    } finally {
      this.csvBusy.set(false);
    }
  }

  protected levelList(levels: readonly string[]): string {
    const names = new Map(
      (this.catalog.country()?.levels ?? []).map((l) => [l.id as string, l.name] as const),
    );
    return levels.map((l) => names.get(l) ?? l).join(', ');
  }

  protected period(p: string | undefined): string {
    return formatPeriod(p);
  }

  protected number(value: number): string {
    return formatNumber(value);
  }

  protected date(iso: string): string {
    return formatDate(iso);
  }

  protected unit(u: string): string {
    return unitLabel(u);
  }
}
