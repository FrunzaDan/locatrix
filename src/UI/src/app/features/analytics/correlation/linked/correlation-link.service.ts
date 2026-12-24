import { computed, inject, Injectable, linkedSignal, Signal, signal } from '@angular/core';
import { isSensitive } from '../../../../shared/indicators/indicator-traits';
import { CorrelationData } from '../correlation-data.service';
import { CorrelationReading } from '../correlation-reading.service';
import { CorrelationSelection } from '../correlation-selection.service';
import { afterBox, LinkPreset, linkSummary, presetIds } from './correlation-linked';

/**
 * The places selected on the 2D correlation chart and its linked map (idea 5, ADR-0080 amendment): a box drawn on the
 * chart, a quick selection (above or below the trend, highest fifth on an axis) or places clicked on the map. Kept
 * while the indicators change (the same places stay picked out), forgotten when the level changes. Off for the 3D
 * chart and for sensitive data (ADR-0048: places are then never picked out across the board).
 */
@Injectable()
export class CorrelationLink {
  private readonly selection = inject(CorrelationSelection);
  private readonly data = inject(CorrelationData);
  private readonly reading = inject(CorrelationReading);

  /** Sensitive X or Y: linking is off and says why. */
  readonly sensitive = computed(
    () =>
      isSensitive(this.selection.xOption()?.indicator) ||
      isSensitive(this.selection.yOption()?.indicator),
  );
  /** Whether places can be selected: the 2D chart, nothing sensitive. */
  readonly allowed = computed(() => !this.selection.is3d() && !this.sensitive());

  /** The place the address picks out (`cplace`, ADR-0118), set by the panel. */
  private readonly address = signal<Signal<string | undefined> | null>(null);
  private readonly asked = computed(() => this.address()?.() ?? null);

  /** A link's place is picked out as it arrives; from then on the reader adds, removes and clears as they like. */
  private readonly picked = linkedSignal<
    { readonly level: string | null; readonly asked: string | null },
    ReadonlySet<string>
  >({
    source: () => ({ level: this.selection.chosenLevel() ?? null, asked: this.asked() }),
    computation: ({ level, asked }, previous) => {
      const sameLevel = previous?.source.level === level;
      if (asked && !(sameLevel && previous?.source.asked === asked)) {
        return new Set([asked]);
      }
      return previous && sameLevel ? previous.value : new Set<string>();
    },
  });
  /** The selected places that are on the chart now. */
  readonly selected = computed<ReadonlySet<string>>(() => {
    if (!this.allowed()) {
      return new Set();
    }
    const picked = this.picked();
    return new Set(
      this.data
        .points()
        .filter((p) => picked.has(p.id))
        .map((p) => p.id),
    );
  });
  /**
   * The address's place while it is still picked out, for the address to keep; null once the reader removed it or when it
   * is not on the chart. Where nothing can be picked out (3D, sensitive data) it is passed through.
   */
  readonly linkedPlace = computed(() => {
    const asked = this.asked();
    return asked && (!this.allowed() || this.selected().has(asked)) ? asked : null;
  });
  /** The chart's dot ids in selection order: the chart's input. */
  readonly selectedIds = computed(() => [...this.selected()]);
  /** Drawing a box on the chart selects (instead of the tooltips). */
  readonly boxing = signal(false);
  /** The map below is open (it loads nothing until then). */
  readonly mapOpen = signal(false);

  readonly summary = computed(() => linkSummary(this.data.points(), this.selected()));
  /** The trend presets need the chart's own fit (none for two sources or too few places). */
  readonly hasTrend = computed(() => this.reading.residualView() !== null);

  connect(place: Signal<string | undefined>): void {
    this.address.set(place);
  }

  /** The places of a box drawn on the chart; Shift adds them to the selection. */
  boxed(ids: readonly string[], add: boolean): void {
    this.picked.set(afterBox(this.selected(), ids, add));
  }

  preset(preset: LinkPreset): void {
    const view = this.reading.residualView();
    this.picked.set(
      new Set(
        presetIds(
          this.data.points(),
          preset,
          view ? { fit: view.fit, logX: view.logX, logY: view.logY } : null,
        ),
      ),
    );
  }

  /** A place clicked on the map: in or out of the selection. */
  toggle(id: string): void {
    if (!this.data.points().some((p) => p.id === id)) {
      return;
    }
    const next = new Set(this.selected());
    if (next.has(id)) {
      next.delete(id);
    } else {
      next.add(id);
    }
    this.picked.set(next);
  }

  remove(id: string): void {
    const next = new Set(this.selected());
    next.delete(id);
    this.picked.set(next);
  }

  clear(): void {
    this.picked.set(new Set());
  }
}
