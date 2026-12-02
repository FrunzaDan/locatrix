import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { Icon } from './icon';
import { IconName } from './icons';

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
  imports: [Icon],
  template: `<lx-icon [name]="meta().icon" [size]="14" /><span>{{ meta().label }}</span>`,
  styles: `
    :host {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 2px 8px 2px 6px;
      border-radius: 999px;
      font-size: 12px;
      font-weight: 600;
      line-height: 18px;
      white-space: nowrap;
    }
    :host(.good) {
      background: #e3f6ea;
      color: #0b5c2a;
    }
    :host(.warning) {
      background: #fdf1d6;
      color: #7a4b00;
    }
    :host(.critical) {
      background: #fde4e4;
      color: #9b1c1c;
    }
    :host(.info) {
      background: #e2eefc;
      color: #0e3d7e;
    }
    :host(.neutral) {
      background: #eef0f3;
      color: #3c4043;
    }
  `,
  host: { '[class]': 'meta().tone' },
})
export class StatusTag {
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
