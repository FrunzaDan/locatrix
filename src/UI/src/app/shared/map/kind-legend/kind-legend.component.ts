import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  output,
} from '@angular/core';
import { MatButton } from '@angular/material/button';
import { IconName } from '../../../core/config/icons.constants';
import { formatNumber } from '../../../core/i18n/format';
import { themedColor } from '../../../core/theme/palette';
import { COLOR_THEME } from '../../../core/theme/theme.service';
import { OverlayGeometry } from '../../../interfaces/catalog';
import { IconComponent } from '../../ui/icon/icon.component';
import { MapMarkerComponent } from '../map-marker/map-marker.component';
import { kindsShownText } from '../overlay-kinds';

/** One kind of feature in a legend. */
export interface LegendKind {
  /** The kind's value in the data, as {@link KindLegendComponent.hidden} and the outputs name it. */
  readonly value: string;
  readonly label: string;
  readonly color: string;
  /** What the map draws in its points or along its lines; null: nothing. */
  readonly icon: IconName | null;
  /** A ranked kind: the colour means "worse", not just "different". */
  readonly warning?: boolean;
  /** Its features in the year shown, beside its name; 0: none to switch on or off. Absent when not known. */
  readonly count?: number;
}

/**
 * A map layer's legend that filters it: every kind is a button (`aria-pressed`: drawn), with "Only" beside it, and "Show
 * all" while something is switched off. The page keeps what is hidden.
 */
@Component({
  selector: 'lx-kind-legend',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent, MapMarkerComponent, MatButton],
  templateUrl: './kind-legend.component.html',
  styleUrl: './kind-legend.component.scss',
})
export class KindLegendComponent {
  private readonly theme = inject(COLOR_THEME);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  readonly kinds = input.required<readonly LegendKind[]>();
  readonly hidden = input<readonly string[]>([]);
  /** The list's accessible name. */
  readonly label = input.required<string>();
  readonly geometry = input.required<OverlayGeometry>();
  /** Whether the map draws icons in the layer's points: the legend then shows the same discs. */
  readonly markers = input(false);
  /** Says what leaves out the kinds switched off and that the layer's file has them; false for a layer without a file. */
  readonly downloadNote = input(true);

  readonly shownChange = output<{ readonly value: string; readonly shown: boolean }>();
  readonly onlyChosen = output<string>();
  readonly allChosen = output<void>();

  protected readonly rows = computed(() => {
    const hidden = new Set(this.hidden());
    const shown = this.kinds().filter((k) => !hidden.has(k.value));
    return this.kinds().map((k) => ({
      ...k,
      ink: themedColor(k.color, this.theme()),
      shown: !hidden.has(k.value),
      none: k.count === 0,
      number: k.count ? formatNumber(k.count) : '',
      only: hidden.size > 0 && shown.length === 1 && shown[0].value === k.value,
    }));
  });
  protected readonly status = computed(
    () => kindsShownText({ kinds: this.kinds(), hidden: this.hidden() }) ?? '',
  );

  protected toggle({ value, shown, none }: { value: string; shown: boolean; none: boolean }): void {
    if (!none) {
      this.shownChange.emit({ value, shown: !shown });
    }
  }

  protected only(value: string, already: boolean): void {
    if (already) {
      this.allChosen.emit();
    } else {
      this.onlyChosen.emit(value);
    }
  }

  /** "Show all" goes with its press: the focus stays in the legend. */
  protected showAll(): void {
    this.allChosen.emit();
    this.host.nativeElement.querySelector<HTMLElement>('button.kind')?.focus();
  }

  protected onlyLabel(label: string): string {
    return $localize`:Accessible name of the button beside a legend entry that leaves only that kind of feature on the map@@overlayKinds.onlyLabel:Show only: ${label}:kind:`;
  }
}
