import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MatButton } from '@angular/material/button';
import { MatTableModule } from '@angular/material/table';
import { firstValueFrom } from 'rxjs';
import { CatalogStore } from '../../services/catalog-store.service';
import { GeographyStore } from '../../services/geography-store.service';
import { ObservationStore } from '../../services/observation-store.service';
import { IconComponent } from '../icon/icon.component';
import { NewTabLinkComponent } from '../new-tab-link/new-tab-link.component';
import { CopyLinkComponent } from '../copy-link/copy-link.component';
import { PageHeaderComponent } from '../page-header/page-header.component';
import { StatusTagComponent } from '../status-tag/status-tag.component';
import { ViewStateComponent } from '../view-state/view-state.component';
import {
  CsvPart,
  CsvValue,
  csvParts,
  csvSize,
  downloadCsv,
  downloadText,
  partFilename,
  partNote,
} from '../../utils/export';
import { EXCEL_ROW_LIMIT } from '../../constants/export.constants';
import { ObservationIndex } from '../../utils/observation-index';
import { APP_CONFIG } from '../../constants/app-config.constants';
import { GeoLevel } from '../../interfaces/geography';
import { creditLines, credits, datasetCredit, jsonCredits } from '../../utils/download-credits';
import { DataDisclaimerComponent } from '../data-disclaimer/data-disclaimer.component';
import { valueFlag } from '../../utils/flags';
import { formatDate, formatNumber, formatPeriod, unitLabel } from '../../utils/format';

const CSV_HEADER = [
  'indicator',
  'geo_id',
  'geo_name',
  'geo_level',
  'period',
  'value',
  'unit',
  'flag',
  'flag_meaning',
] as const;

/** Dataset detail: metadata, licence and attribution, indicators, provenance and downloads. */
@Component({
  selector: 'lx-dataset-detail-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    NewTabLinkComponent,
    CopyLinkComponent,
    RouterLink,
    MatButton,
    MatTableModule,
    IconComponent,
    PageHeaderComponent,
    StatusTagComponent,
    ViewStateComponent,
    DataDisclaimerComponent,
  ],
  templateUrl: './dataset-detail.component.html',
  styleUrl: './dataset-detail.component.scss',
})
export class DatasetDetailComponent {
  protected readonly catalog = inject(CatalogStore);
  private readonly geography = inject(GeographyStore);
  private readonly observations = inject(ObservationStore);
  private readonly appName = inject(APP_CONFIG).appName;
  protected readonly excelRowLimit = inject(EXCEL_ROW_LIMIT);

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
  /** What the downloads must say about their sources and licences: what the Sources and licences card shows. */
  private readonly credits = computed(() => {
    const d = this.dataset();
    return d
      ? credits(
          [
            datasetCredit(d, this.sources(), {
              appName: this.appName,
              levelName: (l: GeoLevel) => this.levelList([l]),
            }),
          ],
          this.appName,
        )
      : null;
  });
  protected readonly indicatorColumns = ['name', 'unit', 'aggregation', 'derived', 'map'];
  protected readonly levelNames = computed(() => this.levelList(this.dataset()?.geoLevels ?? []));

  protected readonly showAllUrls = signal(false);
  protected readonly visibleUrls = computed(() => {
    const urls = this.dataset()?.provenance.sourceUrls ?? [];
    return this.showAllUrls() ? urls : urls.slice(0, 5);
  });

  /**
   * When the whole CSV has more rows than Excel opens (the catalog's observation count + header + notes), the page
   * says so next to the button and offers Excel-sized parts that each carry the notes (ADR-0025 amendment).
   */
  protected readonly excelPlan = computed(() => {
    const d = this.dataset();
    const credited = this.credits();
    if (!d || !credited) {
      return null;
    }
    const notes = creditLines(credited).length;
    const size = csvSize(d.observationCount, notes, this.excelRowLimit);
    return size.fitsExcel
      ? null
      : { size, parts: csvParts(d.observationCount, notes, this.excelRowLimit) };
  });

  protected readonly csvBusy = signal(false);
  protected readonly jsonBusy = signal(false);
  protected readonly csvError = signal<string | null>(null);

  /**
   * The observations as one JSON file, as published or, for a dataset published per year, joined from its yearly
   * files (ADR-0009, 2026-12-03 amendment), so a download never gives only the list of parts. Its sources, licences
   * and disclaimer are added as top-level members, before the rows.
   */
  protected async downloadJson(): Promise<void> {
    const d = this.dataset();
    const credited = this.credits();
    if (!d || !credited) {
      return;
    }
    this.jsonBusy.set(true);
    this.csvError.set(null);
    try {
      const index = await firstValueFrom(this.observations.index(d.id));
      const { columns, rows, ...head } = index.artifact;
      const file = { ...head, title: d.title, ...jsonCredits(credited), columns, rows };
      downloadText(`${d.id}-${d.version}.json`, JSON.stringify(file), 'application/json');
    } catch {
      this.csvError.set('The observations could not be loaded, so the JSON was not created.');
    } finally {
      this.jsonBusy.set(false);
    }
  }

  /**
   * CSV in long format with entity names and units, then the sources, licences and disclaimer as note rows. Always the
   * whole table in one file (pandas and R read it all); `excelPlan` warns when Excel cannot.
   */
  protected async downloadCsv(): Promise<void> {
    await this.writeCsv((index, notes) => {
      downloadCsv(this.csvName(), CSV_HEADER, this.csvRows(index), notes, { split: false });
    });
  }

  /** One Excel-sized part of the CSV, with the part's note and all the credits (`csvParts`). */
  protected async downloadCsvPart(planned: CsvPart): Promise<void> {
    await this.writeCsv((index, notes) => {
      const rows = index.artifact.rows.length;
      const p = csvParts(rows, notes.length, this.excelRowLimit)[planned.part - 1];
      if (!p || p.parts !== planned.parts) {
        // The catalog's count planned other parts than the loaded rows give: say so instead of a wrong file.
        throw new Error(
          `The dataset has ${formatNumber(rows)} rows, not the ${formatNumber(planned.total)} the catalog lists, so the parts no longer match. ` +
            'Download the whole CSV or the JSON instead.',
        );
      }
      downloadCsv(
        partFilename(this.csvName(), p),
        CSV_HEADER,
        this.csvRows(index, p.from, p.to),
        [partNote(p, this.excelRowLimit), ...notes],
        { split: false },
      );
    });
  }

  private async writeCsv(
    write: (index: ObservationIndex, notes: readonly string[]) => void,
  ): Promise<void> {
    const credited = this.credits();
    const d = this.dataset();
    if (!d || !credited) {
      return;
    }
    this.csvBusy.set(true);
    this.csvError.set(null);
    let index: ObservationIndex;
    try {
      index = await firstValueFrom(this.observations.index(d.id));
    } catch {
      this.csvError.set('The observations could not be loaded, so the CSV was not created.');
      this.csvBusy.set(false);
      return;
    }
    try {
      write(index, creditLines(credited));
    } catch (e) {
      this.csvError.set(e instanceof Error ? e.message : 'The CSV could not be created.');
    } finally {
      this.csvBusy.set(false);
    }
  }

  private csvName(): string {
    const d = this.dataset();
    return d ? `${d.id}-${d.version}.csv` : 'dataset.csv';
  }

  private csvRows(index: ObservationIndex, from = 0, to?: number): CsvValue[][] {
    const d = this.dataset();
    if (!d) {
      return [];
    }
    const indicators = new Map(d.indicators.map((i) => [i.id, i] as const));
    return index.artifact.rows.slice(from, to).map(([indicator, geo, period, value, code]) => {
      const entity = this.geography.entity(geo);
      const flag = valueFlag(d, code);
      return [
        indicator,
        geo,
        entity?.name ?? '',
        entity?.level ?? '',
        period,
        value,
        indicators.get(indicator)?.unit ?? '',
        flag?.code ?? '',
        flag?.described ? flag.label : '',
      ];
    });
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
