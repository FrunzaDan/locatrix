import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { IconComponent } from '../icon/icon.component';
import { IconName } from '../../../core/config/icons.constants';

type Tone = 'good' | 'warning' | 'critical' | 'info' | 'neutral';

const STATUS: Record<string, { label: string; tone: Tone; icon: IconName }> = {
  published: {
    label: $localize`:Status of a dataset or build step that was published@@datasets.statusTag.published:Published`,
    tone: 'good',
    icon: 'check_circle',
  },
  partial: {
    label: $localize`:Status of a dataset or build step published with some parts missing@@datasets.statusTag.partial:Partial`,
    tone: 'warning',
    icon: 'error',
  },
  stale: {
    label: $localize`:Status of a dataset whose latest build failed, so an older version stays published@@datasets.statusTag.stale:Stale`,
    tone: 'warning',
    icon: 'history',
  },
  failed: {
    label: $localize`:Status of a dataset or build step that failed@@datasets.statusTag.failed:Failed`,
    tone: 'critical',
    icon: 'cancel',
  },
  allowed: {
    label: $localize`:A source's licence allows commercial use@@datasets.statusTag.commercialAllowed:Commercial use allowed`,
    tone: 'good',
    icon: 'check',
  },
  'not-allowed': {
    label: $localize`:A source's licence forbids commercial use@@datasets.statusTag.commercialNotAllowed:Non-commercial only`,
    tone: 'critical',
    icon: 'block',
  },
  unconfirmed: {
    label: $localize`:A source's commercial-use terms are not confirmed@@datasets.statusTag.commercialUnconfirmed:Commercial terms unconfirmed`,
    tone: 'warning',
    icon: 'help',
  },
  info: {
    label: $localize`:Severity of an informational build-report message@@datasets.statusTag.info:Info`,
    tone: 'info',
    icon: 'info',
  },
  warning: {
    label: $localize`:Severity of a build-report warning@@datasets.statusTag.warning:Warning`,
    tone: 'warning',
    icon: 'warning',
  },
  error: {
    label: $localize`:Severity of a build-report error@@datasets.statusTag.error:Error`,
    tone: 'critical',
    icon: 'cancel',
  },
};

/**
 * Status always shown as icon + label (never colour alone). Text uses dark inks that pass contrast on the tint. The tag
 * pops in when shown; a changed status turns its new icon in.
 */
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
