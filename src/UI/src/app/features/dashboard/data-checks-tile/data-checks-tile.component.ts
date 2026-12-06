import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { APP_CONFIG } from '../../../core/config/app-config.constants';
import { LocatrixDataSource } from '../../../core/data/data-source.service';
import { formatPeriod } from '../../../core/i18n/format';
import { appLanguage } from '../../../core/i18n/locale';
import { valueOf } from '../../../core/stores/resource-value';
import {
  countryFindings,
  listedPlaces,
  localiseChecks,
  placesListed,
} from '../../../shared/analytics/two-source-checks';
import { IconComponent } from '../../../shared/ui/icon/icon.component';
import { SourceChipComponent } from '../../../shared/ui/source-chip/source-chip.component';
import { CatalogStore } from '../../../core/stores/catalog-store.service';
import { SourceInfo } from '../../../interfaces/catalog';
import { datasetLink } from '../../../shared/url/app-links';

interface TileItem {
  readonly id: string;
  readonly title: string;
  readonly count: string;
  readonly periods: string;
  /** The two datasets compared, linked to their pages, and the sources of both. */
  readonly datasets: readonly { id: string; title: string }[];
  readonly sources: readonly SourceInfo[];
}

/**
 * The dashboard's "Data checks" tile (ADR-0042): each two-source finding of `checks.json` with how many places it lists
 * and both periods, linking to Data operations. Reads `checks.json` only (never the build report). Nothing is shown
 * when the file cannot be loaded or has no finding for the country: the dashboard does not depend on it.
 */
@Component({
  selector: 'lx-data-checks-tile',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, IconComponent, SourceChipComponent],
  templateUrl: './data-checks-tile.component.html',
  styleUrl: './data-checks-tile.component.scss',
})
export class DataChecksTileComponent {
  private readonly dataSource = inject(LocatrixDataSource);
  private readonly catalog = inject(CatalogStore);
  protected readonly datasetLink = datasetLink;
  private readonly countryCode = inject(APP_CONFIG).defaultCountry;

  private readonly checks = rxResource({ stream: () => this.dataSource.checks() });

  protected readonly items = computed<readonly TileItem[]>(() => {
    const value = valueOf(this.checks);
    if (!value) {
      return [];
    }
    return countryFindings(localiseChecks(value, appLanguage()), this.countryCode).map((f) => {
      const ids = [...new Set([f.a.datasetId, f.b.datasetId])];
      const datasets = ids.flatMap((id) => {
        const d = this.catalog.dataset(id);
        return d ? [{ id, title: d.title }] : [];
      });
      const sourceIds = [
        ...new Set(ids.flatMap((id) => this.catalog.dataset(id)?.sourceIds ?? [])),
      ];
      return {
        id: f.id,
        title: f.title,
        count: placesListed(listedPlaces(f)),
        periods: `${formatPeriod(f.a.period)} · ${formatPeriod(f.b.period)}`,
        datasets,
        sources: this.catalog.sources(sourceIds),
      };
    });
  });
}
