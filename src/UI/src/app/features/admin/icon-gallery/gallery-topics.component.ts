import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { formatNumber } from '../../../core/i18n/format';
import { CatalogStore } from '../../../core/stores/catalog-store.service';
import { categoryIcon } from '../../../shared/indicators/data-icons';
import { IconComponent } from '../../../shared/ui/icon/icon.component';
import { whyText } from './gallery-text';
import { TopicGroup, topicGroups } from './icon-gallery';

/**
 * Every indicator of the catalog under the word that gave it its icon, one fold per category. A fold's list is made
 * when it is first opened: there are thousands of indicators.
 */
@Component({
  selector: 'lx-gallery-topics',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent],
  templateUrl: './gallery-topics.component.html',
  styleUrl: './gallery-topics.component.scss',
})
export class GalleryTopicsComponent {
  protected readonly catalog = inject(CatalogStore);
  protected readonly groups = computed(() => topicGroups(this.catalog.datasets()));
  protected readonly opened = signal<ReadonlySet<string>>(new Set());
  protected readonly categoryIcon = categoryIcon;
  protected readonly whyText = whyText;
  protected readonly number = (value: number): string => formatNumber(value);

  protected open(event: Event, category: string): void {
    if ((event.target as HTMLDetailsElement).open) {
      this.opened.update((set) => new Set(set).add(category));
    }
  }

  protected countText({ total, byCategory }: TopicGroup): string {
    return $localize`:Icon gallery, beside a category, how many indicators it has and how many have no icon of their own@@iconGallery.topics.count:Indicators: ${formatNumber(total)}:total:, with the category's icon: ${formatNumber(byCategory)}:byCategory:`;
  }
}
