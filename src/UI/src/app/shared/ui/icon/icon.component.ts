import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { IconName, ICONS } from '../../../core/config/icons.constants';

/**
 * Inline SVG icon (Material Symbols outlined). Decorative by default (`aria-hidden`); pass `label` when the icon
 * carries meaning on its own. Inherits colour from `currentColor` and sizes with `size` (px, default 1.25em).
 */
@Component({
  selector: 'lx-icon',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './icon.component.html',
  styleUrl: './icon.component.scss',
  host: {
    '[attr.aria-hidden]': 'label() ? null : "true"',
    '[attr.role]': 'label() ? "img" : null',
    '[attr.aria-label]': 'label() || null',
  },
})
export class IconComponent {
  readonly name = input.required<IconName>();
  readonly size = input<number | null>(null);
  readonly label = input('');

  protected readonly path = computed(() => ICONS[this.name()]);
  protected readonly px = computed(() => {
    const size = this.size();
    return size === null ? '1.25em' : `${size}`;
  });
}
