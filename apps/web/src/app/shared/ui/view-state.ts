import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { Icon } from './icon';

/** Loading / error / empty placeholder. Errors are always shown, never swallowed. */
@Component({
  selector: 'lx-view-state',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon],
  template: `
    @switch (kind()) {
      @case ('loading') {
        <lx-icon name="progress_activity" class="spin" [size]="20" />
        <span>{{ message() || 'Loading…' }}</span>
      }
      @case ('error') {
        <lx-icon name="warning" class="error" [size]="20" />
        <span role="alert">{{ message() || 'Something went wrong while loading data.' }}</span>
      }
      @default {
        <lx-icon name="inbox" [size]="20" />
        <span>{{ message() || 'No data available.' }}</span>
      }
    }
  `,
  styles: `
    :host {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 10px;
      padding: 32px 16px;
      color: var(--lx-text-secondary);
      font-size: 14px;
      text-align: center;
    }
    .error {
      color: #dc3c3d;
    }
  `,
})
export class ViewState {
  readonly kind = input<'loading' | 'error' | 'empty'>('loading');
  readonly message = input('');
}
