import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  input,
  output,
  viewChild,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { FORM_FIELD_DEFAULTS } from '../../../core/config/form-field-defaults';
import { formatNumber } from '../../../core/i18n/format';
import { SourceInfo } from '../../../interfaces/catalog';
import { GeoLevel } from '../../../interfaces/geography';
import { PlacePickerComponent } from '../../../shared/geography/place-picker/place-picker.component';
import { IconComponent } from '../../../shared/ui/icon/icon.component';
import { SourceChipComponent } from '../../../shared/ui/source-chip/source-chip.component';
import { parseNumber } from '../find-query';
import { DEFAULT_KM, MAX_KM, MIN_KM, NearCondition, usableKm } from './find-near';

/**
 * The distance condition of a search: first a place picker ("close to which place"), then the kilometres and the place,
 * with what is measured under them (`nearHow`): a straight line, never a road. A change is
 * emitted whole; the page writes it to the address.
 */
@Component({
  selector: 'lx-find-near',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [FORM_FIELD_DEFAULTS],
  imports: [
    IconComponent,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    PlacePickerComponent,
    SourceChipComponent,
  ],
  templateUrl: './find-near.component.html',
  styleUrl: './find-near.component.scss',
})
export class FindNearComponent {
  readonly near = input.required<NearCondition | null>();
  /** The name of the place searched around. */
  readonly place = input('');
  /** The level of the places that can be searched around: the finest. */
  readonly centreLevel = input.required<GeoLevel>();
  /** Whether that is the level searched too: the place itself is then left out of the results. */
  readonly sameLevel = input.required<boolean>();
  /** Whether the positions of the places could not be loaded. */
  readonly failed = input(false);
  /** How the distances are measured (`nearHow`). */
  readonly how = input.required<string>();
  /** Who publishes what the centres come from. */
  readonly sources = input.required<readonly SourceInfo[]>();
  readonly changed = output<NearCondition>();
  readonly removed = output<void>();

  private readonly picker = viewChild(PlacePickerComponent);
  private readonly kmField = viewChild('kmField', { read: ElementRef<HTMLInputElement> });

  protected readonly levels = computed(() => [this.centreLevel()]);
  protected readonly min = MIN_KM;
  protected readonly max = MAX_KM;
  protected readonly range = `${formatNumber(MIN_KM)}–${formatNumber(MAX_KM)} km`;

  /** Where the keyboard goes on after a place was chosen or removed: the kilometres, else the picker. */
  element(): HTMLElement | undefined {
    return this.kmField()?.nativeElement ?? this.picker()?.element();
  }

  protected pick(placeId: string): void {
    this.changed.emit({ placeId, km: this.near()?.km ?? DEFAULT_KM });
  }

  /** A distance typed; one that cannot be searched shows again the distance still searched. */
  protected setKm(field: HTMLInputElement): void {
    const near = this.near();
    const km = parseNumber(field.value.trim().replace(',', '.'));
    if (near && usableKm(km)) {
      this.changed.emit({ ...near, km: Math.round(km * 10) / 10 });
    } else {
      field.value = String(near?.km ?? '');
    }
  }
}
