import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MatButton } from '@angular/material/button';
import { MatTableModule } from '@angular/material/table';
import { firstValueFrom } from 'rxjs';
import { CatalogStore } from '../../services/catalog-store.service';
import { LocatrixDataSource } from '../../services/data-source.service';
import { GeographyStore } from '../../services/geography-store.service';
import { ObservationStore } from '../../services/observation-store.service';
import { IconComponent } from '../icon/icon.component';
import { PageHeaderComponent } from '../page-header/page-header.component';
import { StatusTagComponent } from '../status-tag/status-tag.component';
import { ViewStateComponent } from '../view-state/view-state.component';
import { CsvValue, downloadCsv } from '../../utils/export';
import { formatDate, formatNumber, formatPeriod, unitLabel } from '../../utils/format';

/** Dataset detail: metadata, licence and attribution, indicators, provenance and downloads. */
@Component({
  selector: 'lx-dataset-detail-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink,
    MatButton,
    MatTableModule,
    IconComponent,
    PageHeaderComponent,
    StatusTagComponent,
    ViewStateComponent,
  ],
  templateUrl: './dataset-detail.component.html',
  styleUrl: './dataset-detail.component.scss',
})
export class DatasetDetailComponent {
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
