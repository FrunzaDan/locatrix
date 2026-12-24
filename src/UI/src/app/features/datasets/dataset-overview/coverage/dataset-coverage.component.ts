import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { formatNumber, formatPeriod } from '../../../../core/i18n/format';
import { CatalogStore } from '../../../../core/stores/catalog-store.service';
import { GeographyStore } from '../../../../core/stores/geography-store.service';
import { IndicatorRef } from '../../../../interfaces/catalog';
import { GeoLevel } from '../../../../interfaces/geography';
import { AppLink, exploreLink, placeLink } from '../../../../shared/url/app-links';
import { CoverageCell, CoverageRow } from '../dataset-overview';

/**
 * "Coverage" (UX wave 3): one row per level of the dataset, one cell per period, shaded by how many of the level's
 * places have a value of the indicator then (a count, `coverageGrid`); a cell whose year was not loaded (a dataset
 * published per year) is marked as published without a count. Each row says the same in words and links to Explore
 * at that level and its latest period (a level of one place: that place's page).
 */
@Component({
  selector: 'lx-dataset-coverage',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink],
  templateUrl: './dataset-coverage.component.html',
  styleUrl: './dataset-coverage.component.scss',
})
export class DatasetCoverageComponent {
  readonly rows = input.required<readonly CoverageRow<GeoLevel>[]>();
  readonly periods = input.required<readonly string[]>();
  readonly indicator = input.required<IndicatorRef>();

  private readonly catalog = inject(CatalogStore);
  private readonly geography = inject(GeographyStore);

  /** Whether some cells are published but not counted (their year not loaded). */
  protected readonly hasPresent = computed(() =>
    this.rows().some((r) => r.cells.some((c) => c.state === 'present')),
  );

  /** A level of one place (the country) links to that place's page; any other to Explore at that level. */
  protected explore(row: CoverageRow<GeoLevel>): AppLink {
    const places = this.geography.atLevel(row.level);
    return places.length === 1
      ? placeLink(places[0].id, this.indicator())
      : exploreLink(this.indicator(), { level: row.level, period: row.latest?.period });
  }

  protected cellTitle(row: CoverageRow<GeoLevel>, cell: CoverageCell): string {
    const period = formatPeriod(cell.period);
    switch (cell.state) {
      case 'count': {
        const count = this.catalog.levelCount(row.level, cell.count);
        return `${period}: ${count}`;
      }
      case 'present':
        return $localize`:Tooltip of a coverage cell whose values are published but not counted on the page; period is e.g. 2021@@datasetOverview.coverage.present:${period}:period:: values published`;
      default:
        return $localize`:Tooltip of a coverage cell without values; period is e.g. 2021@@datasetOverview.coverage.none:${period}:period:: no values`;
    }
  }

  /** "Values in 12 of 15 periods; 2024: 42 of 42 counties" (the count left out when its year is not loaded). */
  protected summary(row: CoverageRow<GeoLevel>): string {
    const periods = formatNumber(row.periodCount);
    const all = formatNumber(this.periods().length);
    const head = $localize`:Coverage of one level of a dataset, how many of its periods have values, e.g. "Values in 12 of 15 periods"@@datasetOverview.coverage.periods:Values in ${periods}:count: of ${all}:total: periods`;
    const latest = row.latest;
    if (!latest || latest.count === null) {
      return head;
    }
    const period = formatPeriod(latest.period);
    const count = formatNumber(latest.count);
    const places = this.catalog.levelCount(row.level, row.places);
    return `${head}; ${$localize`:Coverage of one level of a dataset in its latest period, e.g. "2024, 41 of 42 counties" with a colon after the period@@datasetOverview.coverage.latest:${period}:period:: ${count}:count: of ${places}:places:`}`;
  }

  protected shade(cell: CoverageCell): number {
    return cell.state === 'count' ? 0.2 + 0.8 * cell.share : 0;
  }

  protected periodWords(period: string | undefined): string {
    return formatPeriod(period);
  }
}
