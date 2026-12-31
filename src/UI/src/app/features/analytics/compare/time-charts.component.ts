import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { CatalogStore } from '../../../core/stores/catalog-store.service';
import { ContentStore } from '../../../core/stores/content-store.service';
import { WrittenFigure } from '../../../core/stores/country-content';
import { GeographyStore } from '../../../core/stores/geography-store.service';
import { indicatorKey } from '../../../interfaces/catalog';
import { GeoLevel } from '../../../interfaces/geography';
import { joinPlaceNames, PlaceNames } from '../../../shared/geography/place-names';
import { categoryIcon } from '../../../shared/indicators/data-icons';
import { IconComponent } from '../../../shared/ui/icon/icon.component';
import { ON } from '../analytics-url-state.constants';
import { ExamplesFoldDirective } from '../examples-fold.directive';

/** The written view (ADR-0104) with the country's ready-made charts of the Over time tab. */
export const OVER_TIME_VIEW = 'over-time';

/** The same places, whatever their order. */
function samePlaces(a: readonly string[], b: readonly string[]): boolean {
  const set = new Set(a);
  return set.size === new Set(b).size && b.every((id) => set.has(id));
}

/**
 * The Over time tab's ready-made charts: one card per figure the country's content names, a link that opens it
 * (`queryParamsHandling: merge`, `replaceUrl`) for the places the figure names, with the others of their level in grey
 * when it says so, else for the whole country; the one drawn is marked `aria-current`. Its words are the country's too,
 * so no event, figure or place is named here. A figure the catalog lacks, or not published at the level of its places,
 * is left out, and without the view nothing shows. Figures with a `group` stand under that group's heading and note.
 * Closed at first: the chart is what the tab is for. Choosing a card or Escape closes it.
 */
@Component({
  selector: 'lx-time-charts',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ExamplesFoldDirective, IconComponent, RouterLink],
  templateUrl: './time-charts.component.html',
  // One look for the lists of examples of Analytics.
  styleUrls: ['../example-gallery/example-gallery.component.scss', './time-charts.component.scss'],
})
export class TimeChartsComponent {
  private readonly catalog = inject(CatalogStore);
  private readonly content = inject(ContentStore);
  private readonly geography = inject(GeographyStore);
  private readonly placeNames = inject(PlaceNames);

  /** The page's own keys: the indicator drawn (`<dataset>/<indicator>`), the places compared, comma-separated, and `1`
   * while the others of their level stand behind them. */
  readonly indicator = input<string>();
  readonly places = input<string>();
  readonly others = input<string>();

  protected readonly view = computed(() => this.content.view(OVER_TIME_VIEW));
  protected readonly cards = computed(() => {
    const figures = this.view()?.figures ?? [];
    // One list, once: not the national cards first and the others when the places arrive.
    const waits = figures.some((f) => f.places) && !this.geography.ready();
    return waits && !this.geography.failed() ? [] : figures.flatMap((f) => this.card(f));
  });
  /** The cards by the group of their figure, in the order of the content; a view without groups is one, untitled. */
  protected readonly sections = computed(() => {
    const text = this.view()?.text ?? (() => '');
    const cards = this.cards();
    return [...new Set(cards.map((c) => c.group))].map((group, i) => ({
      group,
      title: group ? text(`group.${group}`) : '',
      note: (group && text(`note.${group}`)) || (i === 0 ? text('note') : ''),
      cards: cards.filter((c) => c.group === group),
    }));
  });
  protected readonly activeId = computed(() => {
    const drawn = (this.places() ?? '').split(',').filter(Boolean);
    return this.cards().find(
      (c) =>
        c.key === this.indicator() &&
        samePlaces(c.places, drawn) &&
        c.params.others === (this.others() === ON ? ON : null),
    )?.id;
  });

  /** Whether the list is open (the `<details>` state). */
  protected readonly open = signal(false);

  protected onToggle(event: Event): void {
    this.open.set((event.target as HTMLDetailsElement).open);
  }

  private card(figure: WrittenFigure) {
    const option = figure.refs[0] && this.catalog.indicatorOption(figure.refs[0]);
    const levels: readonly (GeoLevel | undefined)[] = figure.places?.map(
      (id) => this.geography.entity(id)?.level,
    ) ?? ['country'];
    if (!option || !levels.every((l) => l && option.dataset.geoLevels.includes(l))) {
      return [];
    }
    const key = indicatorKey(option.ref);
    const places = figure.places ?? [this.geography.countryCode];
    return [
      {
        id: figure.id,
        group: figure.group,
        key,
        places,
        title: figure.label ?? option.indicator.name,
        about: figure.text('about'),
        name: option.indicator.name,
        /** Which places it opens; none said for the whole country. */
        placeNames: figure.places
          ? joinPlaceNames(figure.places.map((id) => this.placeNames.name(id)))
          : '',
        theme: this.catalog.categoryName(option.dataset.category),
        icon: categoryIcon(option.dataset.category),
        params: { indicator: key, places: places.join(','), others: figure.others ? ON : null },
      },
    ];
  }
}
