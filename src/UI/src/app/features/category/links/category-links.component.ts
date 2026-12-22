import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { formatNumber } from '../../../core/i18n/format';
import { CatalogStore } from '../../../core/stores/catalog-store.service';
import { GeoLevel } from '../../../interfaces/geography';
import { LinkSide } from '../../../interfaces/links';
import { categoryIcon } from '../../../shared/indicators/data-icons';
import { bothFrom, sameYear, yearsDiffer } from '../../../shared/knowledge/pattern-years';
import { AppLink, categoryLink } from '../../../shared/url/app-links';
import { IconComponent } from '../../../shared/ui/icon/icon.component';
import { CategoryLink, correlationLink } from '../category-links';

/** One link as the list shows it, words ready. */
interface LinkRow {
  readonly key: string;
  readonly own: string;
  readonly other: string;
  readonly sentence: string;
  readonly years: string;
  readonly open: AppLink;
  readonly otherCategory: string;
}

/**
 * "Links found" on a category's page (UX wave 3, ADR-0079): the strongest links the build found between this
 * category's indicators and another category's (`category-links.ts`), each opening in Analytics → Correlation. Said as
 * a pattern across places to look at, never a cause; no colour, no rank, no judgement.
 */
@Component({
  selector: 'lx-category-links',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent, RouterLink],
  templateUrl: './category-links.component.html',
  styleUrl: './category-links.component.scss',
})
export class CategoryLinksComponent {
  readonly links = input.required<readonly CategoryLink[]>();
  /** The Analytics Links tab filtered on this category. */
  readonly all = input.required<AppLink>();

  protected readonly catalog = inject(CatalogStore);
  protected readonly icon = categoryIcon;
  protected readonly categoryLink = categoryLink;

  protected rows(): LinkRow[] {
    return this.links().map((l) => {
      const own = this.nameOf(l.own);
      const other = this.nameOf(l.other);
      const places = this.catalog.levelCount(l.level as GeoLevel, l.link.n);
      const rho = formatNumber(l.link.spearmanRho, 2);
      const sentence =
        l.link.spearmanRho >= 0
          ? $localize`:A link on a category's page whose two values rise together across places; places is a count such as 42 counties, rho Spearman's rank correlation@@categoryPage.links.together:Across ${places}:places:, where one is higher the other tends to be higher too (ρ ${rho}:rho:).`
          : $localize`:A link on a category's page whose values go opposite ways across places; places is a count such as 42 counties, rho Spearman's rank correlation@@categoryPage.links.opposite:Across ${places}:places:, where one is higher the other tends to be lower (ρ ${rho}:rho:).`;
      return {
        key: `${l.level}|${l.own.datasetId}/${l.own.indicatorId}|${l.other.datasetId}/${l.other.indicatorId}`,
        own,
        other,
        sentence,
        years: sameYear(l.own.period, l.other.period)
          ? bothFrom(l.own.period)
          : yearsDiffer(l.own.period, l.other.period),
        open: correlationLink(l),
        otherCategory: l.otherCategory,
      };
    });
  }

  private nameOf(side: LinkSide): string {
    return (
      this.catalog.indicatorOption({ datasetId: side.datasetId, indicatorId: side.indicatorId })
        ?.indicator.name ?? side.indicatorId
    );
  }
}
