import { IconComponent } from '../../../../shared/ui/icon/icon.component';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { formatNumber } from '../../../../core/i18n/format';
import { rangeText } from '../../../../core/i18n/range-text';
import { placeLink, AppLink } from '../../../../shared/url/app-links';
import { PlaceValue, SpreadBin } from '../dataset-overview';
import { PlaceNames } from '../../../../shared/geography/place-names';
import { IndicatorRef } from '../../../../interfaces/catalog';
import { PointsAtDirective } from '../../../../shared/pointed-place/points-at.directive';
import { PointedPlace } from '../../../../shared/pointed-place/pointed-place.service';

/** One column of the spread as drawn: its places, its words and its height. */
interface SpreadColumn {
  readonly key: string;
  /** Under the column, short: the value range or the category. */
  readonly title: string;
  /** Its accessible name: the count and the range or category, in words. */
  readonly label: string;
  readonly places: readonly PlaceValue[];
  readonly farOut: boolean;
  /** The map's colour of the column's middle place; null for an empty column. */
  readonly color: string | null;
  /** 0–1 of the tallest column. */
  readonly height: number;
}

/** How many places a chosen column lists before "Show all". */
const LISTED = 60;

/**
 * "How the values spread" (UX wave 3): the places of one level counted in columns along the values (`spreadBins`,
 * far-out values in the end columns) or, for a categorical indicator, one column per category. Each column is a
 * button: choosing it lists its places, each a link to its page with its published value. Only counts are drawn; the
 * columns' edges are never shown as numbers, only the lowest and highest published value in each.
 */
@Component({
  selector: 'lx-dataset-spread',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [PointsAtDirective, IconComponent, RouterLink],
  templateUrl: './dataset-spread.component.html',
  styleUrl: './dataset-spread.component.scss',
})
export class DatasetSpreadComponent {
  /** The indicator shown: a place opens at its value of it. */
  readonly indicator = input<IndicatorRef | null>(null);
  readonly bins = input<readonly SpreadBin[]>([]);
  /** A categorical indicator's places per category (`categoryCounts`); null for a numeric one. */
  readonly categories = input<
    readonly { label: string; ids: readonly string[]; code?: number }[] | null
  >(null);
  readonly format = input.required<(value: number) => string>();
  /** A value's (or a category's place's) colour on the map, in the theme on screen. */
  readonly color = input.required<(value: number) => string>();
  /** "12 counties" in the build's language (`CatalogStore.levelCount`). */
  readonly countWords = input.required<(count: number) => string>();
  /** Accessible name of the row of columns. */
  readonly label = input.required<string>();

  private readonly placeNames = inject(PlaceNames);
  private readonly pointed = inject(PointedPlace, { optional: true });

  /** The column that holds the place another view points at (ADR-0123); null: none. */
  protected readonly pointedColumn = computed(() => {
    const id = this.pointed?.id();
    const at = id ? this.columns().findIndex((c) => c.places.some((p) => p.id === id)) : -1;
    return at < 0 ? null : at;
  });

  protected readonly columns = computed<SpreadColumn[]>(() => {
    const categories = this.categories();
    const raw = categories
      ? categories.map((c, i) => ({
          key: `c${i}`,
          title: c.label,
          label: `${this.countWords()(c.ids.length)}: ${c.label}`,
          places: c.ids.map((id) => ({ id, value: NaN })),
          farOut: false,
          color: c.code === undefined ? null : this.color()(c.code),
        }))
      : this.bins().map((b) => ({
          key: `b${b.index}`,
          title:
            b.low === undefined
              ? ''
              : b.low === b.high
                ? this.format()(b.low)
                : rangeText(this.format()(b.low), this.format()(b.high ?? b.low)),
          label:
            b.low === undefined
              ? this.countWords()(0)
              : `${this.countWords()(b.places.length)}, ${this.rangeWords(b)}`,
          places: b.places,
          farOut: b.farOut,
          color: b.places.length
            ? this.color()(b.places[Math.floor(b.places.length / 2)].value)
            : null,
        }));
    const tallest = Math.max(1, ...raw.map((c) => c.places.length));
    return raw.map((c) => ({ ...c, height: c.places.length / tallest }));
  });

  /** The chosen column; reset when the columns change (another indicator or level). */
  protected readonly chosen = linkedSignal<readonly SpreadColumn[], number | null>({
    source: this.columns,
    computation: () => null,
  });
  protected readonly showAll = linkedSignal({ source: this.chosen, computation: () => false });
  protected readonly chosenColumn = computed(() => {
    const at = this.chosen();
    return at === null ? null : (this.columns()[at] ?? null);
  });
  protected readonly listed = computed(() => {
    const column = this.chosenColumn();
    if (!column) {
      return [];
    }
    return this.showAll() ? column.places : column.places.slice(0, LISTED);
  });
  protected readonly hiddenCount = computed(
    () => (this.chosenColumn()?.places.length ?? 0) - this.listed().length,
  );
  /** Whether the values are categories (no value is printed beside a place). */
  protected readonly categorical = computed(() => this.categories() !== null);

  protected toggle(index: number): void {
    this.chosen.set(this.chosen() === index ? null : index);
  }

  protected name(id: string): string {
    return this.placeNames.name(id);
  }

  protected link(id: string): AppLink {
    return placeLink(id, this.indicator());
  }

  protected number(n: number): string {
    return formatNumber(n);
  }

  private rangeWords(b: SpreadBin): string {
    const low = this.format()(b.low ?? 0);
    const high = this.format()(b.high ?? b.low ?? 0);
    return b.low === b.high
      ? $localize`:Accessible name part of a column of the values' spread holding one value, after how many places, e.g. "at 1,200"@@datasetOverview.spread.one:at ${low}:value:`
      : $localize`:Accessible name part of a column of the values' spread, its lowest and highest published value@@datasetOverview.spread.range:from ${low}:low: to ${high}:high:`;
  }
}
