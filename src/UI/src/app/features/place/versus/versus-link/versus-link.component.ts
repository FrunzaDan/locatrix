import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IconComponent } from '../../../../shared/ui/icon/icon.component';
import { versusQuery } from '../versus';

/**
 * "Compare" next to another place's name on the place page (a neighbour, a twin): opens the side-by-side tab with that
 * place beside the page's place (`?tab=versus&vs=<id>`), keeping the rest of the address.
 */
@Component({
  selector: 'lx-versus-link',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent, RouterLink],
  template: `<a
    class="vs-link"
    [routerLink]="[]"
    [queryParams]="query()"
    queryParamsHandling="merge"
    [attr.aria-label]="label()"
    [title]="label()"
    data-testid="versus-link"
    ><lx-icon name="compare_arrows" [size]="16" /><span
      i18n="
        Short link next to another place's name that shows it side by side with this
        place@@placeVersus.link.text"
      >Compare</span
    ></a
  >`,
  styles: `
    :host {
      display: inline-flex;
      margin-inline-start: 2px;
      vertical-align: middle;
    }
    .vs-link {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      min-height: 24px;
      padding: 0 8px;
      border-radius: 999px;
      font-size: var(--lx-fs-sm);
      color: var(--lx-chip-text);
      background: var(--lx-chip);
      text-decoration: none;
      transition:
        background-color var(--lx-motion-fast) var(--lx-ease-out),
        color var(--lx-motion-fast) var(--lx-ease-out);
      &:hover,
      &:focus-visible {
        color: var(--lx-accent);
        background: var(--lx-accent-soft);
        text-decoration: underline;
      }
    }
    @media print {
      :host {
        display: none;
      }
    }
  `,
})
export class VersusLinkComponent {
  /** The other place's id. */
  readonly other = input.required<string>();
  /** The other place's name, for the link's accessible name. */
  readonly name = input.required<string>();

  protected readonly query = computed(() => versusQuery(this.other()));
  protected readonly label = computed(() => {
    const name = this.name();
    return $localize`:Accessible name of the link that shows another place side by side with this one, e.g. Compare with Cluj side by side@@placeVersus.link.label:Compare with ${name}:name: side by side`;
  });
}
