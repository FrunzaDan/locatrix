import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { MatPaginator } from '@angular/material/paginator';
import { MatSort, MatSortHeader } from '@angular/material/sort';
import { MatTableDataSource, MatTableModule } from '@angular/material/table';
import { IconComponent } from '../icon/icon.component';
import { ValueFlagComponent } from '../value-flag/value-flag.component';
import { downloadCsv, slug } from '../../utils/export';
import { flagLegend, ValueFlag } from '../../utils/flags';
import { formatValue } from '../../utils/format';
import { fold } from '../../utils/text';

export interface GeoValueRow {
  readonly id: string;
  readonly name: string;
  readonly detail?: string;
  readonly value: number | null;
  readonly rank: number | null;
  /** The source's status flag on the value (ADR-0009 amendment), shown in words next to it. */
  readonly flag?: ValueFlag | null;
}

/** Sortable, paginated table of entity values (the table view of the map), with CSV export and a name filter. */
@Component({
  selector: 'lx-geo-value-table',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    MatTableModule,
    MatSort,
    MatSortHeader,
    MatPaginator,
    MatButton,
    MatFormFieldModule,
    MatInput,
    IconComponent,
    ValueFlagComponent,
  ],
  templateUrl: './geo-value-table.component.html',
  styleUrl: './geo-value-table.component.scss',
})
export class GeoValueTableComponent {
  readonly rows = input.required<readonly GeoValueRow[]>();
  readonly unit = input('');
  readonly decimals = input(0);
  /** What rank 1 means: the best place (indicator with a direction, ADR-0015) or the highest value. */
  readonly rankOrder = input<'best' | 'highest'>('highest');
  readonly selectedId = input<string | null>(null);
  readonly showDetail = input(false);
  /** Whether clicking a row selects the entity (shown with a pointer cursor). */
  readonly selectable = input(true);
  readonly entityLabel = input('entities');
  readonly exportName = input('export');
  readonly exportContext = input('');
  readonly pageSize = input(10);
  /** Shows a name filter (diacritics ignored); useful for long lists such as municipalities. */
  readonly filterable = input(false);

  readonly rowSelected = output<string>();

  protected readonly columns = computed(() =>
    this.showDetail() ? ['rank', 'name', 'detail', 'value'] : ['rank', 'name', 'value'],
  );
  protected readonly dataSource = new MatTableDataSource<GeoValueRow>([]);
  /** Explains the flags on the listed values; null when none has one. */
  protected readonly flagLegend = computed(() => flagLegend(this.rows().map((r) => r.flag)));
  protected readonly query = signal('');
  protected readonly matches = signal(0);
  private readonly sort = viewChild(MatSort);
  private readonly paginator = viewChild(MatPaginator);

  constructor() {
    // Entities without a value sort after those with one, whatever the direction.
    this.dataSource.sortingDataAccessor = (row, column) => {
      const missing =
        (this.dataSource.sort?.direction === 'desc' ? -1 : 1) * Number.MAX_SAFE_INTEGER;
      switch (column) {
        case 'rank':
          return row.rank ?? missing;
        case 'value':
          return row.value ?? missing;
        case 'detail':
          return row.detail ?? '';
        default:
          return row.name;
      }
    };
    this.dataSource.filterPredicate = (row, filter) => fold(row.name).includes(filter);
    effect(() => {
      this.dataSource.data = [...this.rows()];
      this.dataSource.filter = fold(this.query().trim());
      this.matches.set(this.dataSource.filteredData.length);
      this.dataSource.paginator?.firstPage();
    });
    effect(() => {
      this.dataSource.sort = this.sort() ?? null;
      this.dataSource.paginator = this.paginator() ?? null;
    });
  }

  protected count(n: number): string {
    return n.toLocaleString('en-GB');
  }

  protected format(value: number | null): string {
    return formatValue(value, this.unit(), this.decimals());
  }

  protected exportCsv(): void {
    const header = [
      `rank (1 = ${this.rankOrder()})`,
      'id',
      'name',
      ...(this.showDetail() ? ['type'] : []),
      'value',
      'unit',
      'flag',
      'flag_meaning',
      'context',
    ];
    const rows = this.rows().map((r) => [
      r.rank,
      r.id,
      r.name,
      ...(this.showDetail() ? [r.detail ?? ''] : []),
      r.value,
      this.unit(),
      r.flag?.code ?? null,
      r.flag?.described ? r.flag.label : null,
      this.exportContext(),
    ]);
    downloadCsv(`${slug(this.exportName())}.csv`, header, rows);
  }
}
