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
  template: `
    <mat-form-field>
      <mat-label>{{ label() }}</mat-label>
      <mat-select [value]="value()" (valueChange)="valueChange.emit($event)" [panelWidth]="null">
        @for (g of groups(); track g.label) {
          <mat-optgroup [label]="g.label">
            @for (i of g.items; track i.value) {
              <mat-option [value]="i.value">{{ i.label }}</mat-option>
            }
          </mat-optgroup>
        }
      </mat-select>
    </mat-form-field>
  `,
  styles: `
    :host {
      display: block;
      min-width: 0;
    }
    mat-form-field {
      width: 100%;
    }
  `,
})
export class IndicatorSelect {
  readonly groups = input.required<readonly SelectGroup[]>();
  readonly value = input<string | null>(null);
  readonly label = input('Indicator');
  readonly valueChange = output<string>();
}
