import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  linkedSignal,
  viewChild,
} from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatSort, MatSortHeader, Sort } from '@angular/material/sort';
import { MatTableModule } from '@angular/material/table';
import { ContentStore } from '../../../core/stores/content-store.service';
import { RouterLink } from '@angular/router';
import { IconComponent } from '../../../shared/ui/icon/icon.component';
import { placeLink } from '../../../shared/url/app-links';
import { formatValue } from '../../../core/i18n/format';
import { GeoLevel } from '../../../interfaces/geography';
import { MoreRowsComponent, rowsShown } from '../more-rows.component';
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
    MoreRowsComponent,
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
  private readonly sort = viewChild(MatSort);
  /** The order chosen in the headings; by name again with each new table. */
  protected readonly order = linkedSignal<MatSort | undefined, Sort>({
    source: this.sort,
    computation: () => ({ active: 'name', direction: 'asc' }),
  });
  /** Every place in that order. Names compare in the country's collation (by code units "Ș" comes after "Z"). */
  protected readonly sorted = computed<readonly CorrelationPoint[]>(() => {
    const points = this.data.points();
    const { active, direction } = this.order();
    if (!active || direction === '') {
      return points;
    }
    const sign = direction === 'asc' ? 1 : -1;
    const byName = this.byName();
    return [...points].sort(
      (a, b) =>
        sign *
        (active === 'x' || active === 'y' || active === 'z'
          ? a[active] - b[active]
          : byName(a.name, b.name)),
    );
  });
  /** How many rows are drawn; back to one page when the places or their values change. */
  protected readonly rowsShown = rowsShown(this.data.points);
  /** The rows drawn, as written. */
  protected readonly tableRows = computed(() => {
    const [x, y, z] = [this.xAxis(), this.yAxis(), this.zAxis()];
    return this.sorted()
      .slice(0, this.rowsShown())
      .map((p) => ({
        id: p.id,
        name: p.name,
        link: placeLink(p.id),
        x: formatValue(p.x, x.unit, x.decimals),
        y: formatValue(p.y, y.unit, y.decimals),
        z: formatValue(p.z, z.unit, z.decimals),
      }));
  });
  protected readonly rowId = (_: number, row: { readonly id: string }): string => row.id;

  protected exportCsv(): void {
    this.downloads.exportCsv();
  }

  protected levelName(level: GeoLevel | null): string {
    return this.selection.levelName(level);
  }
}
