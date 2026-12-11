import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';

/** An entry of a {@link SwatchLegendComponent}: its colour, its words and how many places it holds. */
export interface SwatchEntry {
  readonly color: string;
  readonly label: string;
  /** How many places of the map are in it; null when not known (places without a value on tiled boundaries). */
  readonly count: number | null;
}

/**
 * A plain legend of colour swatches, for a map drawn without its own legend (the correlation maps) or a chart's colour
 * key. Pointing at an entry, or focusing it, emits its index so the page can bring out its places and dim the others,
 * and says under the list how many places it holds, as `lx-map-legend` does (hover wave, idea 2). Leaving emits null.
 */
@Component({
  selector: 'lx-swatch-legend',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './swatch-legend.component.html',
  styleUrl: './swatch-legend.component.scss',
  host: { '[class.row]': 'row()' },
})
export class SwatchLegendComponent {
  readonly entries = input.required<readonly SwatchEntry[]>();
  readonly label = input.required<string>();
  /** Entries side by side, wrapping, instead of one under another. */
  readonly row = input(false);
  /** The index of the entry under the pointer or focus; null when none. */
  readonly hovered = output<number | null>();

  protected readonly hot = signal<number | null>(null);
  protected readonly hotCount = computed(() => {
    const at = this.hot();
    return at === null ? null : (this.entries()[at]?.count ?? null);
  });

  protected enter(at: number): void {
    if (this.hot() === at) {
      return;
    }
    this.hot.set(at);
    this.hovered.emit(at);
  }

  protected leave(): void {
    if (this.hot() !== null) {
      this.hot.set(null);
      this.hovered.emit(null);
    }
  }
}
