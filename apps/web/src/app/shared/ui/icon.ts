import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { IconName, ICONS } from './icons';

/**
 * Inline SVG icon (Material Symbols outlined). Decorative by default (`aria-hidden`); pass `label` when the icon
 * carries meaning on its own. Inherits colour from `currentColor` and sizes with `size` (px, default 1.25em).
 */
@Component({
  selector: 'lx-icon',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <svg
      viewBox="0 -960 960 960"
      [attr.width]="px()"
      [attr.height]="px()"
      fill="currentColor"
      focusable="false"
    >
      <path [attr.d]="path()" />
    </svg>
  `,
  styles: `
    :host {
      display: inline-flex;
      flex: none;
      line-height: 0;
      vertical-align: middle;
    }
    :host(.spin) svg {
      animation: lx-spin 1s linear infinite;
    }
    @keyframes lx-spin {
      to {
        transform: rotate(360deg);
      }
    }
  `,
  host: {
    '[attr.aria-hidden]': 'label() ? null : "true"',
    '[attr.role]': 'label() ? "img" : null',
    '[attr.aria-label]': 'label() || null',
  },
})
export class Icon {
  readonly name = input.required<IconName>();
  readonly size = input<number | null>(null);
  readonly label = input('');

  protected readonly path = computed(() => ICONS[this.name()]);
  protected readonly px = computed(() => {
    const size = this.size();
    return size === null ? '1.25em' : `${size}`;
  });
}
