import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { CatalogStore } from '../../../core/stores/catalog-store.service';
import { ContentStore } from '../../../core/stores/content-store.service';
import { GeographyStore } from '../../../core/stores/geography-store.service';
import { indicatorKey } from '../../../interfaces/catalog';
import { categoryIcon } from '../../../shared/indicators/data-icons';
import { IconComponent } from '../../../shared/ui/icon/icon.component';
import { ExamplesFoldDirective } from '../examples-fold.directive';

/** The written view (ADR-0104) with the country's ready-made charts of the Over time tab. */
export const OVER_TIME_VIEW = 'over-time';

/**
 * The Over time tab's ready-made charts: one card per national figure the country's content names, a link that opens it
 * for the whole country (`queryParamsHandling: merge`, `replaceUrl`), the one drawn marked `aria-current`. Its words are
 * the country's too, so no event or figure is named here; a figure the catalog lacks is left out, and without the view
 * nothing shows. Closed at first: the chart is what the tab is for. Choosing a card or Escape closes it.
 */
@Component({
  selector: 'lx-time-charts',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ExamplesFoldDirective, IconComponent, RouterLink],
  templateUrl: './time-charts.component.html',
  // One look for the lists of examples of Analytics.
  styleUrls: ['../gaps/gaps-gallery.component.scss', './time-charts.component.scss'],
})
export class TimeChartsComponent {
  private readonly catalog = inject(CatalogStore);
  private readonly content = inject(ContentStore);
  private readonly country = inject(GeographyStore).countryCode;

  /** The page's own keys: the indicator drawn (`<dataset>/<indicator>`) and the places compared, comma-separated. */
  readonly indicator = input<string>();
  readonly places = input<string>();

  protected readonly view = computed(() => this.content.view(OVER_TIME_VIEW));
  protected readonly cards = computed(() =>
    (this.view()?.figures ?? []).flatMap((figure) => {
      const option = figure.refs[0] && this.catalog.indicatorOption(figure.refs[0]);
      if (!option?.dataset.geoLevels.includes('country')) {
        return [];
      }
      const key = indicatorKey(option.ref);
      return [
        {
          id: figure.id,
          key,
          title: figure.label ?? option.indicator.name,
          about: figure.text('about'),
          name: option.indicator.name,
          theme: this.catalog.categoryName(option.dataset.category),
          icon: categoryIcon(option.dataset.category),
          params: { indicator: key, places: this.country, others: null },
        },
      ];
    }),
  );
  protected readonly activeId = computed(() =>
    this.places() === this.country
      ? (this.cards().find((c) => c.key === this.indicator())?.id ?? null)
      : null,
  );

  /** Whether the list is open (the `<details>` state). */
  protected readonly open = signal(false);

  protected onToggle(event: Event): void {
    this.open.set((event.target as HTMLDetailsElement).open);
  }
}
