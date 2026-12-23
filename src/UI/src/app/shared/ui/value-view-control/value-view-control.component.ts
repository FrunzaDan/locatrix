import { FORM_FIELD_DEFAULTS } from '../../../core/config/form-field-defaults';
import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { formatPeriod } from '../../../core/i18n/format';
import {
  BrokenView,
  ValueView,
  ValueViewKind,
  viewChoice,
  ViewOption,
} from '../../analytics/value-view';
import { viewWithChoice } from '../../url/value-view-url';
import { IconComponent } from '../icon/icon.component';

let nextId = 0;

/**
 * "Values: As published / Change since … / Per inhabitant / Per km²" (wave 11): which values the map shows
 * (`shared/analytics/value-view.ts`). Shows each option a branch offers, and the option's own second select ("Since",
 * "Population") while it is chosen. Hidden while "As published" is the only option. Explore's side panel and God's
 * Eye's layer panel; the page owns the view and the URL.
 */
@Component({
  selector: 'lx-value-view-control',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [FORM_FIELD_DEFAULTS],
  imports: [IconComponent, MatButtonModule, MatFormFieldModule, MatSelectModule],
  templateUrl: './value-view-control.component.html',
  styleUrl: './value-view-control.component.scss',
})
export class ValueViewControlComponent {
  /** What each branch offers for the indicator shown ("As published" first). */
  readonly options = input.required<readonly ViewOption[]>();
  readonly view = input.required<ValueView>();
  /** Why the control is disabled (God's Eye with a second indicator); null when it is not. */
  readonly disabledReason = input<string | null>(null);
  /** Why the chosen view cannot be computed here (`ViewedValues.unavailable`); the published values are shown. */
  readonly unavailable = input<string | null>(null);
  /** Changes left out because the series breaks between the two periods (`ViewedValues.broken`, ADR-0106). */
  readonly broken = input<BrokenView | null>(null);
  readonly viewChange = output<ValueView>();

  protected readonly hintId = `lx-value-view-hint-${nextId++}`;
  protected readonly current = computed(() =>
    this.options().find((o) => o.kind === this.view().kind),
  );
  protected readonly choice = computed(() => viewChoice(this.view()));

  /** The same view from the first period of the new method, offered while changes are left out for a break. */
  protected readonly nearest = computed(() => {
    const view = this.broken()?.view;
    return view && !this.disabledReason()
      ? { view, period: formatPeriod(viewChoice(view)!) }
      : null;
  });

  protected pick(kind: ValueViewKind): void {
    const option = this.options().find((o) => o.kind === kind);
    if (option && kind !== this.view().kind) {
      this.viewChange.emit(option.view);
    }
  }

  protected pickChoice(choice: string): void {
    const option = this.current();
    if (option && choice !== this.choice()) {
      this.viewChange.emit(viewWithChoice(option, choice));
    }
  }
}
