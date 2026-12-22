import { Dialog } from '@angular/cdk/dialog';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  Injector,
  input,
} from '@angular/core';
import { formatPeriod, formatValue } from '../../core/i18n/format';
import { CatalogStore } from '../../core/stores/catalog-store.service';
import { categoryLabel } from '../indicators/indicator-traits';
import { IconComponent } from '../ui/icon/icon.component';
import { ValueDetailsData, valueDetailsData } from './value-details';

/**
 * "Details" beside a value (ADR-0084): opens the value's details in a dialog (the value with its rank, flags and who
 * made it; what it measures; which ones, for a count; its sources and table). Shows nothing without a published value,
 * a period and a place, so it can sit beside any value. Give it the published value, never a value view's.
 *
 * With `openAt="connected"` it is a line of text, "What is it connected to?", that opens the same dialog at the
 * figure's connected data (ADR-0100). The caller shows it only where there is some.
 */
@Component({
  selector: 'lx-value-details',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent],
  template: `
    @if (data() && openAt() === 'connected') {
      <button
        type="button"
        class="text-button"
        aria-haspopup="dialog"
        [attr.aria-label]="connectedLabel()"
        (click)="open()"
        data-testid="value-details-connected"
      >
        <lx-icon name="hub" [size]="16" />{{ connectedText }}
      </button>
    } @else if (data()) {
      <button
        type="button"
        class="details-button"
        aria-haspopup="dialog"
        [attr.aria-label]="label()"
        [title]="label()"
        (click)="open()"
        data-testid="value-details"
      >
        <lx-icon name="info" [size]="16" />
      </button>
    }
  `,
  styleUrl: './value-details-button.component.scss',
})
export class ValueDetailsButtonComponent {
  readonly datasetId = input.required<string>();
  readonly indicatorId = input.required<string>();
  readonly placeId = input.required<string | null | undefined>();
  readonly period = input.required<string | null | undefined>();
  /** The published value; null or undefined: no button. */
  readonly value = input.required<number | null | undefined>();
  /** Its source status flag code. */
  readonly flag = input<string | null | undefined>(null);
  /** The place's name, for the accessible name ("Details of 3: Museums, Cluj, 2025"). */
  readonly placeName = input('');
  /** The part of the dialog to open at. */
  readonly openAt = input<ValueDetailsData['openAt']>();

  private readonly catalog = inject(CatalogStore);
  private readonly injector = inject(Injector);

  protected readonly data = computed(() =>
    valueDetailsData(
      { datasetId: this.datasetId(), indicatorId: this.indicatorId() },
      this.placeId(),
      this.period(),
      this.value(),
      this.flag(),
    ),
  );
  protected readonly label = computed(() => {
    const d = this.data();
    const indicator = this.catalog.indicatorOption({
      datasetId: this.datasetId(),
      indicatorId: this.indicatorId(),
    })?.indicator;
    if (!d || !indicator) {
      return '';
    }
    const value =
      categoryLabel(indicator, d.value) ?? formatValue(d.value, indicator.unit, indicator.decimals);
    const name = indicator.name;
    const period = formatPeriod(d.period);
    const place = this.placeName();
    return place
      ? $localize`:Accessible name of the button beside a value that opens its details; VALUE with its unit, INDICATOR e.g. Museums, PLACE the place, PERIOD e.g. 2025@@valueDetails.button.labelPlace:Details of ${value}:value:: ${name}:indicator:, ${place}:place:, ${period}:period:`
      : $localize`:Accessible name of the button beside a value that opens its details; VALUE with its unit, INDICATOR e.g. Museums, PERIOD e.g. 2025@@valueDetails.button.label:Details of ${value}:value:: ${name}:indicator:, ${period}:period:`;
  });

  protected readonly connectedText = $localize`:Button under a value on a place's page that opens the figures connected to it@@valueDetails.button.connected:What is it connected to?`;
  /** The visible words first, then whose value it is. */
  protected readonly connectedLabel = computed(() => `${this.connectedText} ${this.label()}`);

  protected async open(): Promise<void> {
    const data = this.data();
    if (!data) {
      return;
    }
    const { ValueDetailsDialogComponent } = await import('./value-details-dialog.component');
    this.injector.get(Dialog).open(ValueDetailsDialogComponent, {
      injector: this.injector,
      data: { ...data, openAt: this.openAt() },
      ariaLabelledBy: 'lx-value-details-title',
      ariaModal: true,
      restoreFocus: true,
      autoFocus: 'first-tabbable',
      hasBackdrop: true,
      width: 'min(760px, calc(100vw - 24px))',
      maxHeight: 'calc(100vh - 48px)',
    });
  }
}
