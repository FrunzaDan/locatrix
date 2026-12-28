import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  viewChild,
} from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatSort, MatSortHeader } from '@angular/material/sort';
import { MatTableDataSource, MatTableModule } from '@angular/material/table';
import { ContentStore } from '../../../core/stores/content-store.service';
import { RouterLink } from '@angular/router';
import { IconComponent } from '../../../shared/ui/icon/icon.component';
import { placeLink } from '../../../shared/url/app-links';
import { formatValue } from '../../../core/i18n/format';
import { GeoLevel } from '../../../interfaces/geography';
import { CorrelationPoint } from './correlation-model';
import { CorrelationSelection } from './correlation-selection.service';
import { CorrelationData } from './correlation-data.service';
import { CorrelationChart } from './correlation-chart.service';
import { CorrelationExport } from './correlation-export.service';
import { ScrollHintDirective } from '../../../shared/ui/scroll-hint/scroll-hint.directive';

/**
 * "Table view" under the correlation chart: the places with their values on each axis, sortable, linked to the
 * places' pages, and the CSV download ({@link CorrelationExport.exportCsv}). None while the next case loads.
 */
@Component({
  selector: 'lx-correlation-table',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ScrollHintDirective,
    MatButton,
    MatSort,
    MatSortHeader,
    MatTableModule,
    RouterLink,
    IconComponent,
  ],
  templateUrl: './correlation-table.component.html',
  styleUrl: './correlation-table.component.scss',
})
export class CorrelationTableComponent {
  private readonly selection = inject(CorrelationSelection);
  private readonly data = inject(CorrelationData);
  private readonly downloads = inject(CorrelationExport);
  private readonly byName = inject(ContentStore).byName;

  protected readonly holding = inject(CorrelationChart).holding;
  protected readonly chosenLevel = this.selection.chosenLevel;
  protected readonly xAxis = this.data.xAxis;
  protected readonly yAxis = this.data.yAxis;
  protected readonly zAxis = this.data.zAxis;
  protected readonly tableColumns = computed(() =>
    this.selection.is3d() ? ['name', 'x', 'y', 'z'] : ['name', 'x', 'y'],
  );
  protected readonly tableSource = new MatTableDataSource<CorrelationPoint>([]);
  private readonly sort = viewChild(MatSort);

  constructor() {
    // Names compare in the country's collation (the default sort compares code units: "Ș" after "Z").
    this.tableSource.sortData = (data, sort) => {
      const column = sort.active;
      if (!column || sort.direction === '') {
        return data;
      }
      const sign = sort.direction === 'asc' ? 1 : -1;
      const byName = this.byName();
      return data.sort(
        (a, b) =>
          sign *
          (column === 'x' || column === 'y' || column === 'z'
            ? a[column] - b[column]
            : byName(a.name, b.name)),
      );
    };
    effect(() => {
      this.tableSource.data = this.data.points();
    });
    effect(() => {
      this.tableSource.sort = this.sort() ?? null;
    });
  }

  protected exportCsv(): void {
    this.downloads.exportCsv();
  }

  protected levelName(level: GeoLevel | null): string {
    return this.selection.levelName(level);
  }

  protected placeCommands(id: string): readonly string[] {
    return placeLink(id).commands;
  }

  protected formatX(value: number): string {
    return formatValue(value, this.xAxis().unit, this.xAxis().decimals);
  }

  protected formatY(value: number): string {
    return formatValue(value, this.yAxis().unit, this.yAxis().decimals);
  }

  protected formatZ(value: number): string {
    return formatValue(value, this.zAxis().unit, this.zAxis().decimals);
  }
}
