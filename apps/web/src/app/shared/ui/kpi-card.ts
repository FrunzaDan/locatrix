import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { Icon } from './icon';
import { IconName } from './icons';

/** Stat tile: label, hero value (proportional figures, system sans), optional delta and caption. */
@Component({
  selector: 'lx-kpi-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon],
  template: `
    <div class="label">
      @if (icon()) {
        <lx-icon [name]="icon()!" />
      }
      {{ label() }}
    </div>
    <div class="value">{{ value() }}</div>
    @if (delta()) {
      <div class="delta">{{ delta() }}</div>
    }
    @if (caption()) {
      <div class="caption">{{ caption() }}</div>
    }
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: 6px;
      padding: 18px 20px;
      background: var(--lx-surface);
      border: 1px solid var(--lx-border);
      border-radius: var(--lx-radius);
      min-width: 0;
    }
    .label {
      display: flex;
      align-items: center;
      gap: 8px;
      font-size: 13px;
      color: var(--lx-text-secondary);
      font-weight: 500;
    }
    .label lx-icon {
      color: var(--lx-accent);
    }
    .value {
      font-size: 30px;
      font-weight: 650;
      letter-spacing: -0.02em;
      color: var(--lx-text);
      line-height: 1.1;
    }
    .delta {
      font-size: 13px;
      color: var(--lx-text);
      font-weight: 500;
    }
    .caption {
      font-size: 12px;
      color: var(--lx-text-secondary);
      line-height: 1.4;
    }
  `,
})
export class KpiCard {
  readonly label = input.required<string>();
  readonly value = input.required<string>();
  readonly delta = input('');
  readonly caption = input('');
  readonly icon = input<IconName | null>(null);
}
