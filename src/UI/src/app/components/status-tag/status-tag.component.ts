import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { IconComponent } from '../icon/icon.component';
import { IconName } from '../../constants/icons.constants';

type Tone = 'good' | 'warning' | 'critical' | 'info' | 'neutral';

const STATUS: Record<string, { label: string; tone: Tone; icon: IconName }> = {
  published: { label: 'Published', tone: 'good', icon: 'check_circle' },
  partial: { label: 'Partial', tone: 'warning', icon: 'error' },
  stale: { label: 'Stale', tone: 'warning', icon: 'history' },
  failed: { label: 'Failed', tone: 'critical', icon: 'cancel' },
  allowed: { label: 'Commercial use allowed', tone: 'good', icon: 'check' },
  'not-allowed': { label: 'Non-commercial only', tone: 'critical', icon: 'block' },
  unconfirmed: { label: 'Commercial terms unconfirmed', tone: 'warning', icon: 'help' },
  info: { label: 'Info', tone: 'info', icon: 'info' },
  warning: { label: 'Warning', tone: 'warning', icon: 'warning' },
  error: { label: 'Error', tone: 'critical', icon: 'cancel' },
};

/** Status always shown as icon + label (never colour alone). Text uses dark inks that pass contrast on the tint. */
@Component({
  selector: 'lx-status-tag',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent],
  templateUrl: './status-tag.component.html',
  styleUrl: './status-tag.component.scss',
  host: { '[class]': 'meta().tone' },
})
export class StatusTagComponent {
  readonly status = input.required<string>();
  protected readonly meta = computed(
    () =>
      STATUS[this.status()] ?? {
        label: this.status(),
        tone: 'neutral' as const,
        icon: 'circle' as const,
      },
  );
}
