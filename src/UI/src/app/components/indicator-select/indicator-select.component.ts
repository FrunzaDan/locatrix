import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';

export interface SelectGroup {
  readonly label: string;
  readonly items: readonly { readonly label: string; readonly value: string }[];
}

/** Indicator picker: options grouped by dataset. */
@Component({
  selector: 'lx-indicator-select',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatFormFieldModule, MatSelectModule],
  templateUrl: './indicator-select.component.html',
  styleUrl: './indicator-select.component.scss',
})
export class IndicatorSelectComponent {
  readonly groups = input.required<readonly SelectGroup[]>();
  readonly value = input<string | null>(null);
  readonly label = input(
    $localize`:Default label of an indicator picker@@places.indicatorSelect.label:Indicator`,
  );
  readonly valueChange = output<string>();
}
