import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { IconName } from '../../../core/config/icons.constants';
import { glyphInk, themedColor } from '../../../core/theme/palette';
import { COLOR_THEME } from '../../../core/theme/theme.service';
import { IconComponent } from '../../ui/icon/icon.component';

/**
 * A point as the map draws it, for legends, lists and cards: a disc in the layer's colour with the thing's icon in it
 * (`MapFeatureLayer.icon`), a plain dot without one, a ring for an `outlined` layer. Decorative (`aria-hidden`): words
 * always stand beside it.
 */
@Component({
  selector: 'lx-map-marker',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent],
  template: `@if (icon(); as name) {
    <lx-icon [name]="name" [size]="glyph()" />
  }`,
  styleUrl: './map-marker.component.scss',
  host: {
    'aria-hidden': 'true',
    '[class.outlined]': 'outlined()',
    '[style.background]': 'outlined() ? null : disc()',
    '[style.color]': 'outlined() ? disc() : ink()',
    '[style.width.px]': 'side()',
    '[style.height.px]': 'side()',
    '[style.margin-inline.px]': 'icon() ? null : size() / 4',
  },
})
export class MapMarkerComponent {
  /** The point's colour as the layer has it (light theme); drawn in the page's. */
  readonly color = input.required<string>();
  readonly icon = input<IconName | null>(null);
  /** Drawn as a ring with the icon in its colour (`MapFeatureLayer.outlined`). */
  readonly outlined = input(false);
  /** The disc's diameter in pixels; a plain dot is half as wide in the same room, so names beside it stay aligned. */
  readonly size = input(22);

  private readonly theme = inject(COLOR_THEME);
  protected readonly disc = computed(() => themedColor(this.color(), this.theme()));
  protected readonly ink = computed(() => glyphInk(this.disc(), this.theme()));
  protected readonly side = computed(() => (this.icon() ? this.size() : this.size() / 2));
  protected readonly glyph = computed(() => Math.round(this.size() * 0.68));
}
