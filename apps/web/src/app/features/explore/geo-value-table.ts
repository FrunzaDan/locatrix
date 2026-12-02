import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  input,
  output,
  viewChild,
} from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatPaginator } from '@angular/material/paginator';
import { MatSort, MatSortHeader } from '@angular/material/sort';
import { MatTableDataSource, MatTableModule } from '@angular/material/table';
import { Icon } from '../../shared/ui/icon';
import { downloadCsv, slug } from '../../shared/util/export';
import { formatValue } from '../../shared/util/format';

export interface GeoValueRow {
  readonly id: string;
  readonly name: string;
  readonly detail?: string;
  readonly value: number | null;
  readonly rank: number | null;
}

/** Sortable, paginated table of entity values (the table view of the map), with CSV export. */
@Component({
  selector: 'lx-geo-value-table',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatTableModule, MatSort, MatSortHeader, MatPaginator, MatButton, Icon],
  template: `
    <div class="toolbar">
      <span class="lx-muted">{{ rows().length }} {{ entityLabel() }}</span>
      <button matButton="outlined" type="button" (click)="exportCsv()">
        <lx-icon name="download" matButtonIcon /> CSV
      </button>
    </div>
    <table
      mat-table
      [dataSource]="dataSource"
      matSort
      matSortActive="rank"
      matSortDirection="asc"
      class="lx-table"
    >
      <ng-container matColumnDef="rank">
        <th mat-header-cell *matHeaderCellDef mat-sort-header class="rank">Rank</th>
        <td mat-cell *matCellDef="let row" class="lx-num">{{ row.rank ?? '–' }}</td>
      </ng-container>
      <ng-container matColumnDef="name">
        <th mat-header-cell *matHeaderCellDef mat-sort-header>Name</th>
        <td mat-cell *matCellDef="let row">{{ row.name }}</td>
      </ng-container>
      <ng-container matColumnDef="detail">
        <th mat-header-cell *matHeaderCellDef mat-sort-header>Type</th>
        <td mat-cell *matCellDef="let row" class="lx-muted">{{ row.detail }}</td>
      </ng-container>
      <ng-container matColumnDef="value">
        <th mat-header-cell *matHeaderCellDef mat-sort-header arrowPosition="before" class="num">
          Value
        </th>
        <td mat-cell *matCellDef="let row" class="num lx-num">{{ format(row.value) }}</td>
      </ng-container>
      <tr mat-header-row *matHeaderRowDef="columns()"></tr>
      <tr
        mat-row
        *matRowDef="let row; columns: columns()"
        [class.selected]="row.id === selectedId()"
        [class.clickable]="selectable()"
        (click)="selectable() && rowSelected.emit(row.id)"
      ></tr>
      <tr class="mat-mdc-row" *matNoDataRow>
        <td class="mat-mdc-cell lx-muted" [attr.colspan]="columns().length">
          No values for this selection.
        </td>
      </tr>
    </table>
    @if (rows().length > pageSize()) {
      <mat-paginator
        [pageSize]="pageSize()"
        [hidePageSize]="true"
        [showFirstLastButtons]="true"
        aria-label="Table pages"
      />
    }
  `,
  styles: `
    :host {
      display: block;
    }
    .toolbar {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 8px;
    }
    .num {
      text-align: right;
    }
    .rank {
      width: 80px;
    }
    .clickable {
      cursor: pointer;
    }
    tr.selected td {
      background: #eef2ff;
      font-weight: 600;
    }
  `,
})
export class GeoValueTable {
  readonly rows = input.required<readonly GeoValueRow[]>();
  readonly unit = input('');
  readonly decimals = input(0);
  readonly selectedId = input<string | null>(null);
  readonly showDetail = input(false);
  /** Whether clicking a row selects the entity (shown with a pointer cursor). */
  readonly selectable = input(true);
  readonly entityLabel = input('entities');
  readonly exportName = input('export');
  readonly exportContext = input('');
  readonly pageSize = input(10);

  readonly rowSelected = output<string>();

  protected readonly columns = computed(() =>
    this.showDetail() ? ['rank', 'name', 'detail', 'value'] : ['rank', 'name', 'value'],
  );
  protected readonly dataSource = new MatTableDataSource<GeoValueRow>([]);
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
    effect(() => {
      this.dataSource.data = [...this.rows()];
    });
    effect(() => {
      this.dataSource.sort = this.sort() ?? null;
      this.dataSource.paginator = this.paginator() ?? null;
    });
  }

  protected format(value: number | null): string {
    return formatValue(value, this.unit(), this.decimals());
  }

  protected exportCsv(): void {
    const header = [
      'rank',
      'id',
      'name',
      ...(this.showDetail() ? ['type'] : []),
      'value',
      'unit',
      'context',
    ];
    const rows = this.rows().map((r) => [
      r.rank,
      r.id,
      r.name,
      ...(this.showDetail() ? [r.detail ?? ''] : []),
      r.value,
      this.unit(),
      this.exportContext(),
    ]);
    downloadCsv(`${slug(this.exportName())}.csv`, header, rows);
  }
}
