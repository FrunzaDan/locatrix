import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { catchError, of } from 'rxjs';
import { formatNumber, formatPeriod, formatValue } from '../../core/i18n/format';
import { nameWithLevel } from '../../core/i18n/text';
import { CatalogStore } from '../../core/stores/catalog-store.service';
import { GeographyStore } from '../../core/stores/geography-store.service';
import { PlaceStore } from '../../core/stores/place-store.service';
import { valueOf } from '../../core/stores/resource-value';
import { IconComponent } from '../ui/icon/icon.component';
import { previewFacts } from './place-preview';
import { placeLocator } from './place-preview-locator';

/** The id the card carries, so a link can name it in `aria-describedby` (only one card exists at a time). */
export const PLACE_PREVIEW_ID = 'lx-place-preview';

const LOCATOR_SIZE = { width: 84, height: 56 } as const;

/**
 * The small card a place link shows on hover or keyboard focus (UX wave 3, ADR-0079): the place's name, level and
 * parent at once with its box inside the country's; the place file's population (with its source), how many ranked
 * values sit in the top and bottom tenth and a strip of their published percentiles once the file is read.
 * Never interactive (`role="tooltip"`, no pointer events): the link under it is the way in.
 */
@Component({
  selector: 'lx-place-preview-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent],
  templateUrl: './place-preview-card.component.html',
  styleUrl: './place-preview-card.component.scss',
  host: { role: 'tooltip', '[id]': 'cardId' },
})
export class PlacePreviewCardComponent {
  readonly placeId = input.required<string>();

  private readonly geography = inject(GeographyStore);
  private readonly catalog = inject(CatalogStore);
  private readonly places = inject(PlaceStore);

  protected readonly cardId = PLACE_PREVIEW_ID;
  protected readonly entity = computed(() =>
    this.geography.entity(this.geography.currentId(this.placeId())),
  );
  protected readonly levelName = computed(() => this.catalog.levelName(this.entity()?.level));
  protected readonly parent = computed(() => this.geography.entity(this.entity()?.parentId));
  /** The larger place with its level, "Sibiu (county)"; the country by its name alone. */
  protected readonly parentName = computed(() => {
    const p = this.parent();
    return p ? nameWithLevel(p.name, p.parentId ? this.catalog.levelName(p.level) : undefined) : '';
  });

  private readonly file = rxResource({
    params: () => this.entity() ?? undefined,
    stream: ({ params }) =>
      this.places.place(params.level, params.id).pipe(catchError(() => of(null))),
  });
  private readonly box = rxResource({
    params: () => this.entity() ?? undefined,
    stream: ({ params }) =>
      placeLocator(this.geography, this.catalog, params.level, params.id, LOCATOR_SIZE),
  });

  protected readonly locator = computed(() => valueOf(this.box) ?? null);
  protected readonly facts = computed(() => {
    const file = valueOf(this.file);
    return file ? previewFacts(file, (id) => this.catalog.dataset(id)) : null;
  });
  protected readonly population = computed(() => {
    const p = this.facts()?.population;
    return p
      ? {
          value: formatValue(p.value, p.unit, p.decimals),
          period: formatPeriod(p.period),
          sources: this.catalog
            .sources(p.sourceIds)
            .map((s) => s.name)
            .join(', '),
        }
      : null;
  });
  protected readonly count = (n: number): string => formatNumber(n);
  protected readonly dots = computed(() => this.facts()?.percentiles ?? []);
}
