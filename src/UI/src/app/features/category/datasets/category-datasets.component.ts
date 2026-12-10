import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { formatNumber, formatPeriod } from '../../../core/i18n/format';
import { CatalogStore } from '../../../core/stores/catalog-store.service';
import { DatasetInfo } from '../../../interfaces/catalog';
import { categoryIcon } from '../../../shared/indicators/data-icons';
import { categoryLink, datasetLink } from '../../../shared/url/app-links';
import { IconComponent } from '../../../shared/ui/icon/icon.component';
import { StatusTagComponent } from '../../../shared/ui/status-tag/status-tag.component';
import { DatasetGroup, periodSpan } from '../category-page';
import { MorphLinkDirective } from '../../../shared/ui/view-transition/view-transition.directives';

/**
 * The datasets of a category's page (UX wave 3, ADR-0079), grouped: the category's own, then each sub-category's under
 * a heading that links to its own page. Each card links to its dataset page and says what the catalog lists: the
 * periods, the levels, how many indicators and the sources.
 */
@Component({
  selector: 'lx-category-datasets',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MorphLinkDirective, IconComponent, RouterLink, StatusTagComponent],
  templateUrl: './category-datasets.component.html',
  styleUrl: './category-datasets.component.scss',
})
export class CategoryDatasetsComponent {
  readonly groups = input.required<readonly DatasetGroup[]>();

  protected readonly catalog = inject(CatalogStore);
  protected readonly icon = categoryIcon;
  protected readonly categoryLink = categoryLink;
  protected readonly datasetLink = datasetLink;
  protected readonly number = formatNumber;

  protected span(d: DatasetInfo): string {
    return periodSpan(d.periods, formatPeriod);
  }

  protected levels(d: DatasetInfo): string {
    return d.geoLevels.map((l) => this.catalog.levelName(l)).join(', ');
  }

  protected sources(d: DatasetInfo): string {
    return this.catalog
      .sources(d.sourceIds)
      .map((s) => s.publisher || s.name)
      .filter((name, i, all) => all.indexOf(name) === i)
      .join(', ');
  }
}
