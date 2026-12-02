import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { IconComponent } from '../icon/icon.component';

/** Loading / error / empty placeholder. Errors are always shown, never swallowed. */
@Component({
  selector: 'lx-view-state',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent],
  templateUrl: './view-state.component.html',
  styleUrl: './view-state.component.scss',
})
export class ViewStateComponent {
  readonly kind = input<'loading' | 'error' | 'empty'>('loading');
  readonly message = input('');
}
