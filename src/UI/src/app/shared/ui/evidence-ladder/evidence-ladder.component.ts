import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { Evidence, EvidenceStatus } from '../../analytics/evidence';
import { GeographyStore } from '../../../core/stores/geography-store.service';
import { NgTemplateOutlet } from '@angular/common';
import { IconComponent } from '../icon/icon.component';
import { IconName } from '../../../core/config/icons.constants';
import { checkLabel, checkText, gradeLabel, gradeLine, statusLabel } from './evidence-texts';

/** The icon of each status: the status is also written, never shown by icon or colour alone. */
const STATUS_ICON: Record<EvidenceStatus, IconName> = {
  pass: 'check_circle',
  warn: 'error',
  fail: 'cancel',
  info: 'info',
  na: 'circle',
};

/**
 * The evidence ladder (ADR-0091): the checks of a pattern, each with what it measured, and the computed grade. With
 * `compact`, only the grade chip (a table row of the Relations tab), the checks in its accessible description and
 * tooltip. Texts never state a result about the world; colours stay neutral (a grade is not better or worse).
 */
@Component({
  selector: 'lx-evidence-ladder',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent, NgTemplateOutlet],
  templateUrl: './evidence-ladder.component.html',
  styleUrl: './evidence-ladder.component.scss',
  host: { '[class.compact]': 'compact()' },
})
export class EvidenceLadderComponent {
  private readonly geography = inject(GeographyStore);

  readonly evidence = input.required<Evidence>();
  /** The X and Y names, for the checks' texts. */
  readonly xName = input('');
  readonly yName = input('');
  /** The control names by id (`size` → "Population density"); a missing one shows its id. */
  readonly controlNames = input<Readonly<Record<string, string>>>({});
  /** Only the grade chip. */
  readonly compact = input(false);

  protected readonly grade = computed(() => gradeLabel(this.evidence().grade));
  protected readonly why = computed(() => {
    const e = this.evidence();
    return gradeLine(e.gradeReason, this.controlName(e.gradeControl));
  });
  protected readonly rows = computed(() =>
    this.evidence().checks.map((check, index) => {
      const control = this.controlName(check.controlId);
      return {
        key: `${check.id}-${check.controlId ?? index}`,
        status: check.status,
        icon: STATUS_ICON[check.status],
        statusText: statusLabel(check.status),
        label: checkLabel(check.id, control),
        text: checkText(check, {
          x: this.xName() || 'X',
          y: this.yName() || 'Y',
          control,
          place: (id) => this.geography.entity(id)?.name ?? id,
        }),
      };
    }),
  );
  /** The checks made, in ladder order, and those that could not be (folded away). */
  protected readonly made = computed(() => this.rows().filter((r) => r.status !== 'na'));
  protected readonly notMade = computed(() => this.rows().filter((r) => r.status === 'na'));
  /** The compact chip's description: the rule, then every check made. */
  protected readonly summary = computed(() =>
    [
      this.why(),
      ...this.rows()
        .filter((r) => r.status !== 'na')
        .map((r) => `${r.label}: ${r.statusText}. ${r.text}`),
    ]
      .filter((line) => line)
      .join(' '),
  );

  private controlName(id: string | undefined): string {
    return id ? (this.controlNames()[id] ?? id) : '';
  }
}
