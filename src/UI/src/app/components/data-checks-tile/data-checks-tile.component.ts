import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { APP_CONFIG } from '../../constants/app-config.constants';
import { LocatrixDataSource } from '../../services/data-source.service';
import { formatPeriod } from '../../utils/format';
import { appLanguage } from '../../utils/locale';
import { valueOf } from '../../utils/resource-value';
import {
  countryFindings,
  listedPlaces,
  localiseChecks,
  placesListed,
} from '../../utils/two-source-checks';
import { IconComponent } from '../icon/icon.component';

interface TileItem {
  readonly id: string;
  readonly title: string;
  readonly count: string;
  readonly periods: string;
}

/**
 * The dashboard's "Data checks" tile (ADR-0042): each two-source finding of `checks.json` with how many places it lists
 * and both periods, linking to Data operations. Reads `checks.json` only (never the build report). Nothing is shown
 * when the file cannot be loaded or has no finding for the country: the dashboard does not depend on it.
 */
@Component({
  selector: 'lx-data-checks-tile',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, IconComponent],
  templateUrl: './data-checks-tile.component.html',
  styleUrl: './data-checks-tile.component.scss',
})
export class DataChecksTileComponent {
  private readonly dataSource = inject(LocatrixDataSource);
  private readonly countryCode = inject(APP_CONFIG).defaultCountry;

  private readonly checks = rxResource({ stream: () => this.dataSource.checks() });

  protected readonly items = computed<readonly TileItem[]>(() => {
    const value = valueOf(this.checks);
    if (!value) {
      return [];
    }
    return countryFindings(localiseChecks(value, appLanguage()), this.countryCode).map((f) => ({
      id: f.id,
      title: f.title,
      count: placesListed(listedPlaces(f)),
      periods: `${formatPeriod(f.a.period)} · ${formatPeriod(f.b.period)}`,
    }));
  });
}
